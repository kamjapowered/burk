// the core flows in firefox (roadmap m18.4), on harness.ts's served root:
// search and selection, an asset's page, audio play and seek, a font,
// the bag exported into a game. one browser for the file. behaviour, never
// pixels. the browser is BURK_FIREFOX, the binary or its firefox-<n> folder,
// else the newest one playwright installed.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { firefox, type Browser, type Page } from "playwright-core";
import { serve, type Served } from "./harness";

const LAYOUTS = [join("firefox", "firefox"), join("firefox", "Nightly.app", "Contents", "MacOS", "firefox")];

function binaryIn(install: string): string {
  return LAYOUTS.map((l) => join(install, l)).find((p) => existsSync(p) && statSync(p).isFile()) ?? "";
}

function newest(): string {
  const home = process.env.HOME || homedir();
  const caches =
    process.platform === "darwin" ? join(home, "Library", "Caches") : process.env.XDG_CACHE_HOME || join(home, ".cache");
  const cache = join(caches, "ms-playwright");
  if (!existsSync(cache)) return "";
  const installs = readdirSync(cache)
    .filter((d) => /^firefox-[0-9]+$/.test(d))
    .sort((a, b) => Number(b.slice(8)) - Number(a.slice(8)));
  return installs.map((d) => binaryIn(join(cache, d))).find((p) => p !== "") ?? "";
}

function firefoxBinary(): string {
  const given = process.env.BURK_FIREFOX || newest();
  const bin = existsSync(given) && statSync(given).isDirectory() ? binaryIn(given) : given;
  if (!existsSync(bin)) throw new Error(`no firefox at BURK_FIREFOX=${JSON.stringify(given)}: run playwright-core install firefox`);
  return bin;
}

let served: Served;
let browser: Browser;
let page: Page;
let errors: string[] = [];
// firefox's own home: the owner's profile folder is never touched, and a
// process macOS keeps out of it can still launch. CFFIXED_USER_HOME is what
// moves it on macOS.
const home = mkdtempSync(join(tmpdir(), "burk-e2e-firefox-"));

beforeAll(async () => {
  served = await serve();
  browser = await firefox.launch({
    executablePath: firefoxBinary(),
    headless: true,
    env: { ...(process.env as Record<string, string>), HOME: home, CFFIXED_USER_HOME: home },
    firefoxUserPrefs: { "media.autoplay.default": 0 },
  });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await served?.stop();
  // macOS makes folders in a home that may refuse deletion: it is in the
  // temp folder, so what stays is the system's to clear.
  try {
    rmSync(home, { recursive: true, force: true });
  } catch {}
});

afterEach(async () => {
  await page?.context().close();
});

// open is a fresh page of the shared browser at path, its errors collected.
async function open(path: string): Promise<Page> {
  errors = [];
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(5_000);
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  await page.goto(served.url + path);
  return page;
}

async function idOf(words: string, path: string): Promise<string> {
  const res = await fetch(`${served.url}/api/search?q=${encodeURIComponent(words)}`);
  const body = (await res.json()) as { hits: { id: string; path: string }[] };
  const hit = body.hits.find((h) => h.path === path);
  if (hit === undefined) throw new Error(`no asset ${path} for ${words}`);
  return hit.id;
}

const selected = () => page.locator(".tile.selected").getAttribute("data-index");

test("search and a click selects a slot", async () => {
  await open("/");
  const bar = page.locator('input[type="search"]');
  await bar.fill("cell");
  await bar.press("Enter");
  await page.waitForFunction(() => (document.querySelector(".count")?.textContent ?? "").includes("10,000"));
  await page.locator('.tile[data-index="0"]').click();
  expect(await selected()).toBe("0");
  expect(errors).toEqual([]);
}, 60_000);

test("opening an asset page from the grid, and back", async () => {
  await open("/?q=door");
  const tile = page.locator('.tile[data-index="0"]');
  await tile.click();
  const id = await tile.getAttribute("data-id");
  await page.getByRole("button", { name: "expand", exact: true }).click();
  await page.waitForSelector("section.asset .viewer");
  expect(new URL(page.url()).pathname).toBe(`/a/${id}`);
  await page.getByRole("button", { name: "collapse", exact: true }).click();
  await page.waitForSelector(".tile[data-id]");
  expect(new URL(page.url()).search).toBe("?q=door");
  expect(errors).toEqual([]);
}, 60_000);

test("audio plays and seeks", async () => {
  await open(`/a/${await idOf("theme_long", "Audio/theme_long.wav")}`);
  const audio = "section.asset .viewer.audio audio";
  const at = () => page.locator(audio).evaluate((a) => (a as HTMLAudioElement).currentTime);
  await page.waitForFunction((s) => (document.querySelector(s) as HTMLAudioElement | null)?.readyState! >= 1, audio);
  await page.locator("section.asset button.play").click();
  await page.waitForFunction((s) => (document.querySelector(s) as HTMLAudioElement).currentTime > 0.3, audio);
  await page.locator("section.asset button.play").click();
  await page.waitForFunction((s) => (document.querySelector(s) as HTMLAudioElement).paused, audio);
  const bar = (await page.locator("section.asset .viewer.audio .progress").boundingBox())!;
  await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.waitForFunction((s) => (document.querySelector(s) as HTMLAudioElement).currentTime > 200, audio);
  expect(await at()).toBeLessThan(400);
  expect(errors).toEqual([]);
}, 60_000);

test("a font renders", async () => {
  await open(`/a/${await idOf("pickup_pixel", "Fonts/pickup_pixel.ttf")}`);
  await page.waitForSelector("section.asset .viewer.font .font-sample");
  await page.waitForFunction(() => {
    const sample = document.querySelector("section.asset .viewer.font .font-sample")!;
    const family = getComputedStyle(sample).fontFamily.split(",")[0]!.replace(/["']/g, "").trim();
    return [...document.fonts].some((f) => f.family.replace(/["']/g, "") === family && f.status === "loaded");
  });
  expect(await page.locator("section.asset .viewer.font .font-sample").count()).toBeGreaterThan(0);
  expect(errors).toEqual([]);
}, 60_000);

test("an asset put in the bag is exported into a game", async () => {
  await open(`/a/${await idOf("footstep_grass", "Audio/footstep_grass.wav")}`);
  await page.locator("section.asset button.put-in-bag").click();
  await page.locator('header a[href="/bag"]').click();
  await page.locator('[data-zone="sidebar"] button[aria-label="game"]').click();
  await page.getByRole("option", { name: "demo", exact: true }).click();
  const row = page.locator('[data-zone="inventory"] .tray-item[data-id]');
  await page.waitForFunction(() => document.querySelector('[data-zone="inventory"] .tray-item .outcome')?.textContent?.trim() === "new");
  const target = ((await row.locator(".target").textContent()) ?? "").trim();
  expect(target).toEndWith("footstep_grass.wav");
  const file = join(served.games, "demo", "assets", target);
  expect(existsSync(file)).toBe(false);
  await page.locator('[data-zone="sidebar"]').getByRole("button", { name: "export", exact: true }).click();
  await page.waitForSelector('[data-zone="sidebar"] .tray-message.done');
  expect(statSync(file).size).toBeGreaterThan(0);
  expect(errors).toEqual([]);
}, 60_000);
