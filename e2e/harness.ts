// harness.ts: what each browser check's file shares (decisions/0009): burk
// is built, gen writes a synthetic root, burk serve runs on it with its
// config and cache in a temp home, the config's games folder a temp folder
// holding the games demo and other, and a drive script steers the chromium
// headless shell through playwright-core, run with bun run. the file's drives
// share one browser (browser.ts). screenshots go to a temp folder for the reviewer, never compared.
import { expect } from "bun:test";
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

const repo = join(import.meta.dir, "..");

// Served is a burk serve running on gen's root.
export interface Served {
  url: string;
  chrome: string; // the headless shell's binary
  shots: string; // where the drives' screenshots go
  games: string; // the config's games folder: demo and other, empty
  cli: (args: string[]) => string; // runs burk with serve's home, its stdout
  stop: () => Promise<void>;
}

// the folders playwright unpacks the headless shell into, inside
// chromium_headless_shell-<n>.
const LAYOUTS = ["linux64", "mac-arm64", "mac-x64"];

// isShell says whether path is a regular file this user can execute.
function isShell(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// shellIn is the headless shell inside a chromium_headless_shell-<n> folder,
// "" when it holds none.
function shellIn(install: string): string {
  const shells = LAYOUTS.map((l) => join(install, `chrome-headless-shell-${l}`, "chrome-headless-shell"));
  return shells.find(isShell) ?? "";
}

// newestShell is the shell of the highest numbered install in playwright's
// cache that holds one, "" when none does.
function newestShell(): string {
  const home = process.env.HOME || homedir();
  const caches =
    process.platform === "darwin" ? join(home, "Library", "Caches") : process.env.XDG_CACHE_HOME || join(home, ".cache");
  const cache = join(caches, "ms-playwright");
  if (!existsSync(cache)) return "";
  const prefix = "chromium_headless_shell-";
  const installs = readdirSync(cache)
    .filter((d) => d.startsWith(prefix))
    .sort((a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length)));
  for (const d of installs) {
    const shell = shellIn(join(cache, d));
    if (shell !== "") return shell;
  }
  return "";
}

// chromeBinary is the headless shell's binary: BURK_CHROME, the binary or the
// chromium_headless_shell-<n> folder playwright installed it in, else the
// newest one installed.
function chromeBinary(): string {
  const given = process.env.BURK_CHROME || newestShell();
  const bin = existsSync(given) && statSync(given).isDirectory() ? shellIn(given) : given;
  if (!isShell(bin)) {
    throw new Error(
      `no chromium headless shell at BURK_CHROME=${JSON.stringify(given)}: run just e2e, ` +
        `or install it with bun run playwright-core install chromium-headless-shell`,
    );
  }
  return bin;
}

// run runs cmd in the repo with the caller's env and GOWORK=off, failing
// with its output when it fails.
export function run(cmd: string[]): void {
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

// serve builds burk, writes gen's root to a temp folder and serves it, its
// home a temp folder too: nothing of the owner's config or cache is read.
export async function serve(categories = false): Promise<Served> {
  const chrome = chromeBinary();
  const tmp = mkdtempSync(join(tmpdir(), "burk-e2e-"));
  const shots = mkdtempSync(join(tmpdir(), "burk-e2e-shots-"));
  const bin = join(tmp, "burk");
  const root = join(tmp, "assets");
  run(["go", "build", "-o", bin, "."]);
  run(["go", "run", "./e2e/gen", root, ...(categories ? ["--categories"] : [])]);
  const home = join(tmp, "home");
  const games = join(tmp, "games");
  for (const game of ["demo", "other"]) mkdirSync(join(games, game), { recursive: true });
  mkdirSync(join(home, ".config", "burk"), { recursive: true });
  writeFileSync(join(home, ".config", "burk", "config.json"), JSON.stringify({ roots: [root], games }));
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), XDG_CACHE_HOME: join(home, ".cache") };
  const server = Bun.spawn([bin, "serve", "--root", root, "--addr", "127.0.0.1:0"], {
    env,
    stdout: "pipe",
    stderr: "inherit",
  });
  const cli = (args: string[]): string => {
    const r = Bun.spawnSync([bin, ...args], { cwd: tmp, env, stdout: "pipe", stderr: "pipe" });
    if (r.exitCode !== 0) throw new Error(`burk ${args.join(" ")}: exit ${r.exitCode}\n${r.stdout}\n${r.stderr}`);
    return r.stdout.toString();
  };
  const stop = async () => {
    await stopBrowser(tmp);
    server.kill();
    await server.exited;
    rmSync(tmp, { recursive: true, force: true });
    console.log(`e2e screenshots: ${shots}`);
  };
  try {
    return { url: await serverURL(server.stdout as ReadableStream<Uint8Array>), chrome, shots, games, cli, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

// the browser of each served root, started by its first drive.
const browsers = new Map<string, { url: string; stop: () => Promise<void> }>();

// browserURL is the websocket of s's browser. it waits without yielding, as
// drive does: browser.ts writes the endpoint to a file.
function browserURL(s: Served): string {
  const key = dirname(s.games);
  const running = browsers.get(key);
  if (running !== undefined) return running.url;
  const out = join(key, "browser.url");
  const child = Bun.spawn(["bun", "run", join(import.meta.dir, "browser.ts")], {
    cwd: repo,
    env: { ...process.env, BURK_CHROME: s.chrome },
    stdin: "pipe",
    stdout: Bun.file(out),
    stderr: "inherit",
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const url = existsSync(out) ? readFileSync(out, "utf8").match(/^(ws:\/\/\S+)\n/)?.[1] : undefined;
    if (url !== undefined) {
      const stop = async () => {
        child.stdin.end();
        await child.exited;
      };
      browsers.set(key, { url, stop });
      return url;
    }
    Bun.sleepSync(20);
  }
  child.kill();
  throw new Error("browser.ts printed no websocket endpoint");
}

async function stopBrowser(key: string): Promise<void> {
  await browsers.get(key)?.stop();
  browsers.delete(key);
}

// Driven is what every drive script reports, beside its own fields.
export interface Driven {
  errors: string[]; // script errors and console errors, a csp violation included
  failure: string; // why the drive stopped early; "" when it did not
}

// drive runs the drive script (a file of e2e/) on s with args, its
// screenshots in a folder of their own named name, and returns its report,
// failing the test on a script error or an early stop.
export function drive<R extends Driven>(s: Served, script: string, name: string, ...args: string[]): R {
  const dir = join(s.shots, name);
  run(["mkdir", "-p", dir]);
  const r = Bun.spawnSync(["bun", "run", join(import.meta.dir, script), s.url, ...args], {
    cwd: repo,
    env: { ...process.env, BURK_BROWSER: browserURL(s), BURK_E2E_SHOTS: dir },
    stdout: "pipe",
    stderr: "pipe",
  });
  const out = r.stdout.toString().trim().split("\n").pop() ?? "";
  if (r.exitCode !== 0 || !out.startsWith("{")) throw new Error(`${script}: exit ${r.exitCode}\n${r.stdout}\n${r.stderr}`);
  const report = JSON.parse(out) as R;
  expect(report.failure).toBe("");
  expect(report.errors).toEqual([]);
  return report;
}
