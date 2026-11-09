// the search page in a real browser (decisions/0009): burk is built, gen
// writes a synthetic root, burk serve runs on it with its config and cache
// in a temp home, and drive.ts steers the chromium headless shell through
// playwright-core. screenshots go to a temp folder for the reviewer, never
// compared. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Report } from "./drive";

const repo = join(import.meta.dir, "..");
let tmp = "";
let shots = "";
let url = "";
let chrome = "";
let server: ReturnType<typeof Bun.spawn> | null = null;

// chromeBinary is BURK_CHROME: the headless shell's binary, or the
// chromium_headless_shell-<n> folder playwright installed it in.
function chromeBinary(): string {
  const given = process.env.BURK_CHROME ?? "";
  let bin = given;
  if (given !== "" && existsSync(given) && statSync(given).isDirectory()) {
    bin = join(given, "chrome-headless-shell-linux64", "chrome-headless-shell");
  }
  if (bin === "" || !existsSync(bin)) {
    throw new Error(
      `no chromium headless shell at BURK_CHROME=${JSON.stringify(given)}: run just e2e, ` +
        `or install it with bunx playwright-core@1.56.1 install chromium-headless-shell`,
    );
  }
  return bin;
}

// run runs cmd in the repo with the caller's env and GOWORK=off, failing
// with its output when it fails.
function run(cmd: string[]): void {
  const r = Bun.spawnSync(cmd, { cwd: repo, env: { ...process.env, GOWORK: "off" }, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`${cmd.join(" ")}: exit ${r.exitCode}\n${r.stdout}\n${r.stderr}`);
}

// serverURL reads the server's stdout until it names http://127.0.0.1:<port>.
async function serverURL(stdout: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stdout.getReader();
  const text = new TextDecoder();
  let seen = "";
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    seen += text.decode(value);
    const m = seen.match(/http:\/\/127\.0\.0\.1:[0-9]+/);
    if (m && !m[0].endsWith(":0")) {
      reader.releaseLock();
      return m[0];
    }
  }
  throw new Error(`burk serve printed no http://127.0.0.1:<port>: ${JSON.stringify(seen)}`);
}

beforeAll(async () => {
  chrome = chromeBinary();
  tmp = mkdtempSync(join(tmpdir(), "burk-e2e-"));
  shots = mkdtempSync(join(tmpdir(), "burk-e2e-shots-"));
  const bin = join(tmp, "burk");
  const root = join(tmp, "assets");
  run(["go", "build", "-o", bin, "."]);
  run(["go", "run", "./e2e/gen", root]);
  const home = join(tmp, "home");
  server = Bun.spawn([bin, "serve", "--root", root, "--addr", "127.0.0.1:0"], {
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), XDG_CACHE_HOME: join(home, ".cache") },
    stdout: "pipe",
    stderr: "inherit",
  });
  url = await serverURL(server.stdout as ReadableStream<Uint8Array>);
}, 120_000);

afterAll(async () => {
  server?.kill();
  await server?.exited;
  if (tmp !== "") rmSync(tmp, { recursive: true, force: true });
  if (shots !== "") console.log(`e2e screenshots: ${shots}`);
});

// drive runs drive.ts on the served app with the searches given, its
// screenshots in their own folder under shots.
function drive(name: string, ...searches: string[]): Report {
  const dir = join(shots, name);
  run(["mkdir", "-p", dir]);
  const r = Bun.spawnSync(["bun", "run", join(import.meta.dir, "drive.ts"), url, ...searches], {
    cwd: repo,
    env: { ...process.env, BURK_CHROME: chrome, BURK_E2E_SHOTS: dir },
    stdout: "pipe",
    stderr: "pipe",
  });
  const out = r.stdout.toString().trim().split("\n").pop() ?? "";
  if (r.exitCode !== 0 || !out.startsWith("{")) throw new Error(`drive.ts: exit ${r.exitCode}\n${r.stdout}\n${r.stderr}`);
  const report = JSON.parse(out) as Report;
  expect(report.failure).toBe("");
  expect(report.errors).toEqual([]);
  return report;
}

test("the page loads: a search bar, no script errors", () => {
  const report = drive("loads");
  expect(report.title).toBe("burk");
  expect(report.searchBar).toBe(true);
}, 30_000);

test("a search lists its results", () => {
  const [step] = drive("search", "door").steps;
  expect(step.total).toBe(3);
  expect(step.items).toHaveLength(3);
  for (const want of ["door_open.png", "door_open.ogg", "door.svg"]) {
    expect(step.items.some((t) => t.includes(want))).toBe(true);
  }
  expect(step.count.includes("3")).toBe(true);
}, 30_000);

test("a search reaches into a nested zip", () => {
  const [step] = drive("nested", "blip").steps;
  expect(step.items).toHaveLength(1);
  expect(step.items[0].includes("blip.wav")).toBe(true);
}, 30_000);

test("a second search replaces the first's results", () => {
  const [first, second] = drive("again", "door", "zzzz").steps;
  expect(first.items).toHaveLength(3);
  expect(second.total).toBe(0);
  expect(second.items).toHaveLength(0);
  expect(second.count.includes("0")).toBe(true);
}, 30_000);
