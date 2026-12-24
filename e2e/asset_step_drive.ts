// asset_step_drive.ts: moving without going back (docs/design.md): on an
// asset page opened from a grid, ← and → open the grid's previous and next
// asset in place of the page (history replaced), and back returns to the
// grid on the asset ended on. steered in the chromium headless shell
// through playwright-core, pinned in the import (decisions/0009), through
// one scenario, at the figma frames' size; prints one json report on
// stdout. asset_step.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/asset_step_drive.ts <url> <scenario>
//
// the page, beyond spot_drive.ts's and asset_page.ts's maps:
//
//	section.asset[data-id]             the asset shown; ← and → replace it
//	  section.keys .key                "←" previous, "→" next, while the
//	                                   page has a grid behind it
//
// scenarios, on gen's root (grid.zip's "cell" assets: 8,000 png, 1,500 wav,
// 500 ttf, in that order):
//
//	walk    /?q=cell: the first slot opened; ←; → 41 times, ← once; escape;
//	        →; enter; the ← keycap; the browser's back
//	edge    /?q=pickup: the last slot opened, →, escape; the town pack's
//	        first slot opened, ←, →, escape
//	direct  /a/<cell 5> loaded by url: ← and →
//	sound   kenney's audio tab: theme_long.wav opened, played, then ←
//	deep    /?q=cell, the grid's second page held back: the 200th slot
//	        opened, →, the page let through, escape
import { chromium, type Page, type Route } from "playwright-core@1.56.1";
import { join } from "node:path";
import { keysOf, openAsset, viewport, watch } from "./asset_page";
import { openPack } from "./pack_page";

const townKey = "assets/town pack.zip";
const kenneyKey = "assets/kenney.zip";

// Spot is the grid as read after a step.
export interface Spot {
  url: string; // pathname + search
  selected: string[]; // .tile.selected data-ids
  index: number; // the selected tile's data-index, -1 when none
  inView: boolean; // the selected tile lies whole inside .grid's box
  chosen: string; // section.chosen's data-id, "" when none
  focused: string; // the data-id of the tile holding the focus, "" when none does
}

// Shown is the asset page as read after a step.
export interface Shown {
  url: string; // pathname + search
  id: string; // section.asset's data-id, "" when none
  history: number; // history.length
}

// Walked is the walk scenario's report.
export interface Walked {
  ids: string[]; // /?q=cell's first 200 hits, in the grid's order
  opened: Shown; // the first slot's page, opened by enter
  keys: [string, string][]; // its keys legend
  left: Shown; // ← there: the first has none before it
  walked: number; // how many of the → presses led to the next asset
  ended: Shown; // after the 41 → and one ←
  endedKeys: [string, string][];
  back: Spot; // escape from there
  arrowed: Spot; // → in the grid then
  keycap: Shown; // enter, then a click on the ← keycap
  browserBack: Spot; // the browser's back from there
}

// Edged is the edge scenario's report.
export interface Edged {
  last: string; // /?q=pickup's last slot
  lastOpened: Shown;
  lastRight: Shown; // → on the last
  lastBack: Spot; // escape then
  first: string; // the town pack's first slot
  second: string; // and the one after it
  firstOpened: Shown;
  firstLeft: Shown; // ← on the first
  firstRight: Shown; // → then
  packBack: Spot; // escape then
}

// Direct is the direct scenario's report.
export interface Direct {
  id: string;
  opened: Shown;
  keys: [string, string][];
  right: Shown;
  left: Shown;
}

// Sounded is the sound scenario's report.
export interface Sounded {
  theme: string;
  before: string; // the slot before theme_long.wav in the grid
  playing: boolean; // theme_long's audio plays after space
  moved: Shown; // after ←
  oldPaused: boolean; // theme_long's <audio>, taken out of the page, is paused
  allPaused: boolean; // every <audio> in the document is paused
}

// Deep is the deep scenario's report.
export interface Deep {
  last: string; // the grid's 200th hit, index 199: the last of its first page
  next: string; // the 201st, index 200: on the page held back
  heldBack: number; // the requests for later pages held back meanwhile
  opened: Shown;
  moved: Shown;
  back: Spot;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Walked | Edged | Direct | Sounded | Deep | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

const assetPath = (id: string) => `/a/${encodeURIComponent(id)}`;

async function hitIDs(words: string, limit: number): Promise<string[]> {
  const res = await fetch(`${url}/api/search?q=${encodeURIComponent(words)}&limit=${limit}`);
  const body = (await res.json()) as { hits: { id: string }[] };
  return body.hits.map((h) => h.id);
}

async function shownOf(page: Page): Promise<Shown> {
  return page.evaluate(() => ({
    url: location.pathname + location.search,
    id: document.querySelector("section.asset")?.getAttribute("data-id") ?? "",
    history: history.length,
  }));
}

// shownAfter waits for the page of id, its facts read, and reads the page
// whether it came or not; a short wait for a step that should do nothing.
async function shownAfter(page: Page, id: string, wait = 3_000): Promise<Shown> {
  await page.waitForSelector(`section.asset[data-id="${id}"] aside.side section.asset-pack dl.facts dd`, { timeout: wait }).catch(() => undefined);
  await page.waitForTimeout(200);
  return shownOf(page);
}

async function spotOf(page: Page): Promise<Spot> {
  return page.evaluate(() => {
    const grid = document.querySelector(".grid");
    const sel = [...document.querySelectorAll(".tile.selected")];
    const first = sel[0];
    let inView = false;
    if (grid !== null && first !== undefined) {
      const g = grid.getBoundingClientRect();
      const t = first.getBoundingClientRect();
      inView = t.top >= g.top - 1 && t.bottom <= g.bottom + 1 && t.height > 0;
    }
    const focus = document.activeElement;
    return {
      url: location.pathname + location.search,
      selected: sel.map((e) => e.getAttribute("data-id") ?? ""),
      index: first === undefined ? -1 : Number(first.getAttribute("data-index") ?? "-1"),
      inView,
      chosen: document.querySelector("aside.side section.chosen")?.getAttribute("data-id") ?? "",
      focused: focus instanceof HTMLElement && focus.matches(".tile[data-id]") ? (focus.getAttribute("data-id") ?? "") : "",
    };
  });
}

// backTo waits for the grid at path with id selected, and reads it whether
// it came or not.
async function backTo(page: Page, path: string, id: string): Promise<Spot> {
  await page
    .waitForFunction(
      ([path, id]) => location.pathname + location.search === path && document.querySelector(`.tile.selected[data-id="${id}"]`) !== null,
      [path, id] as const,
      { timeout: 3_000 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(300);
  return spotOf(page);
}

// openAt selects the slot id with a click and opens it with enter.
async function openAt(page: Page, id: string): Promise<Shown> {
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");
  return shownAfter(page, id);
}

async function press(page: Page, key: string, id: string, wait = 3_000): Promise<Shown> {
  await page.keyboard.press(key);
  return shownAfter(page, id, wait);
}

async function walkScenario(page: Page): Promise<Walked> {
  const ids = await hitIDs("cell", 200);
  await page.goto(url + "/?q=cell");
  await page.waitForSelector(`.tile[data-id="${ids[0]}"]`);
  const opened = await openAt(page, ids[0]);
  const keys = await keysOf(page);
  const left = await press(page, "ArrowLeft", ids[0], 500);
  let walked = 0;
  for (let i = 1; i <= 41; i++) {
    await page.keyboard.press("ArrowRight");
    const came = await page.waitForFunction((path) => location.pathname === path, assetPath(ids[i]), { timeout: 3_000 }).then(() => true, () => false);
    if (!came) break;
    walked++;
  }
  const ended = await press(page, "ArrowLeft", ids[40]);
  const endedKeys = await keysOf(page);
  await shot(page, "walked");
  await page.keyboard.press("Escape");
  const back = await backTo(page, "/?q=cell", ids[40]);
  await shot(page, "walked-back");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  const arrowed = await spotOf(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");
  await shownAfter(page, ids[41]);
  const caps = page.locator("section.asset aside.side section.keys .key .keycap");
  const at = (await caps.allTextContents()).map((t) => t.trim()).indexOf("←");
  if (at >= 0) await caps.nth(at).click();
  const keycap = await shownAfter(page, ids[40]);
  await page.goBack();
  const browserBack = await backTo(page, "/?q=cell", ids[40]);
  return { ids, opened, keys, left, walked, ended, endedKeys, back, arrowed, keycap, browserBack };
}

async function edgeScenario(page: Page): Promise<Edged> {
  await page.goto(url + "/?q=pickup");
  await page.waitForFunction(() => document.querySelectorAll(".tile[data-id]").length === 10);
  const last = (await page.locator('.tile[data-index="9"]').getAttribute("data-id")) ?? "";
  const lastOpened = await openAt(page, last);
  const lastRight = await press(page, "ArrowRight", last, 500);
  await page.keyboard.press("Escape");
  const lastBack = await backTo(page, "/?q=pickup", last);
  await openPack(page, url, townKey);
  const first = (await page.locator('section.pack .tile[data-index="0"]').getAttribute("data-id")) ?? "";
  const second = (await page.locator('section.pack .tile[data-index="1"]').getAttribute("data-id")) ?? "";
  const firstOpened = await openAt(page, first);
  const firstLeft = await press(page, "ArrowLeft", first, 500);
  const firstRight = await press(page, "ArrowRight", second);
  await page.keyboard.press("Escape");
  const packBack = await backTo(page, `/p/${encodeURIComponent(townKey)}`, second);
  await shot(page, "pack-back");
  return { last, lastOpened, lastRight, lastBack, first, second, firstOpened, firstLeft, firstRight, packBack };
}

async function directScenario(page: Page): Promise<Direct> {
  const id = (await hitIDs("cell", 6))[5];
  await openAsset(page, url, id);
  const opened = await shownOf(page);
  const keys = await keysOf(page);
  const right = await press(page, "ArrowRight", id, 500);
  const left = await press(page, "ArrowLeft", id, 500);
  return { id, opened, keys, right, left };
}

async function soundScenario(page: Page): Promise<Sounded> {
  await openPack(page, url, kenneyKey, "?kind=audio");
  const tile = page.locator("section.pack .tile[data-id]").filter({ has: page.locator(".name", { hasText: "theme_long.wav" }) }).first();
  const theme = (await tile.getAttribute("data-id")) ?? "";
  const index = Number((await tile.getAttribute("data-index")) ?? "0");
  const before = (await page.locator(`section.pack .tile[data-index="${index - 1}"]`).getAttribute("data-id")) ?? "";
  await openAt(page, theme);
  await page.keyboard.press(" ");
  const playing = await page
    .waitForFunction(() => {
      const a = document.querySelector("section.asset .viewer audio");
      return a instanceof HTMLAudioElement && !a.paused && a.currentTime > 0;
    }, undefined, { timeout: 5_000 })
    .then(() => true, () => false);
  const old = await page.evaluateHandle(() => document.querySelector("section.asset .viewer audio"));
  const moved = await press(page, "ArrowLeft", before);
  await page.waitForTimeout(300);
  const oldPaused = await old.evaluate((a) => !(a instanceof HTMLAudioElement) || a.paused);
  const allPaused = await page.evaluate(() => [...document.querySelectorAll("audio")].every((a) => a.paused));
  return { theme, before, playing, moved, oldPaused, allPaused };
}

// columns is how many tiles the grid's first row holds.
async function columns(page: Page): Promise<number> {
  return page.evaluate(() => [...document.querySelectorAll(".tile[data-index]")].filter((t) => (t as HTMLElement).style.top === "0px").length);
}

async function deepScenario(page: Page): Promise<Deep> {
  const ids = await hitIDs("cell", 201);
  const [last, next] = [ids[199], ids[200]];
  // the pages after the first wait here until the page is let through.
  const held: Route[] = [];
  let holding = true;
  await page.route(
    (u) => u.pathname === "/api/search" && u.searchParams.has("after"),
    (route) => {
      if (holding) held.push(route);
      else void route.continue();
    },
  );
  await page.goto(url + "/?q=cell");
  await page.waitForSelector(`.tile[data-id="${ids[0]}"]`);
  const cols = await columns(page);
  if (cols === 0) throw new Error("the grid's first row holds no tile");
  await page.evaluate((top) => {
    const g = document.querySelector(".grid");
    if (g !== null) g.scrollTop = top;
  }, Math.floor(199 / cols) * (152 + 16) - 200);
  await page.waitForSelector(`.tile[data-id="${last}"]`);
  const opened = await openAt(page, last);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  const heldBack = held.length;
  holding = false;
  for (const r of held.splice(0)) await r.continue();
  const moved = await shownAfter(page, next, 5_000);
  await page.keyboard.press("Escape");
  const back = await backTo(page, "/?q=cell", next);
  await shot(page, "deep-back");
  return { last, next, heldBack, opened, moved, back };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  walk: walkScenario,
  edge: edgeScenario,
  direct: directScenario,
  sound: soundScenario,
  deep: deepScenario,
};

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  watch(page, report.errors);
  const run = scenarios[scenario];
  if (run === undefined) throw new Error(`no scenario ${scenario}: want one of ${Object.keys(scenarios).join(", ")}`);
  report.result = await run(page);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
