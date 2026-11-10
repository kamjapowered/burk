// find_drive.ts: search as you type: the grid follows find after a short
// pause in the typing, no enter needed; a burst of typing is one history
// entry, so one back returns to the search before it; enter still searches
// at once; an answer for words typed past never overwrites a newer one.
// steered in the chromium headless shell through playwright-core, pinned in
// the import (decisions/0009); prints one json report on stdout.
// find.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> bun run e2e/find_drive.ts <url> <scenario>
//
// scenarios, on gen's root ("pickup" finds 10, "door" 3; find_page.ts
// types GAP ms apart):
//
//	type   /?q=pickup: find retyped "door"; then back
//	pause  /?q=pickup: "do", a pause, "or"; the audio tab; "s" typed on;
//	       then back three times
//	enter  /?q=pickup: "door" typed at once and enter; then "s" typed on,
//	       its search landed, and enter; then back
//	stale  /: "pi", its search held back, then "ckup" before it answers
//	empty  /?q=pickup: find emptied
//	asset  an asset page: "pickup" typed into find; then back
import { chromium, type Page } from "playwright-core@1.56.1";
import { idOf, openAsset, viewport, watch } from "./asset_page";
import { asked, back, FIND, followed, headed, read, retype, tiles, typeOn, type Found } from "./find_page";

// Typed is the type scenario's report.
export interface Typed {
  before: Found; // /?q=pickup as loaded
  ms: number; // from the last key until the url held door, -1 if it never did
  asked: string[]; // the words of each search asked from the first key on
  after: Found; // once door's search landed
  back: Found; // the browser's back then
}

// Paused is the pause scenario's report.
export interface Paused {
  before: Found;
  paused: number; // ms until the url held "do", -1 if it never did
  typed: Found; // after "or": door
  tabbed: Found; // after the audio tab's click
  again: Found; // after "s" typed on: doors, on audio
  backs: string[]; // the url after each of three backs
  backValues: string[]; // find's value then
}

// Entered is the enter scenario's report.
export interface Entered {
  before: Found;
  at: Found; // read at once after enter
  doorAsked: number; // how often door's search was asked
  entered: Found; // once door's search landed
  burst: Found; // after "s", its search landed
  committed: Found; // and enter then
  back: Found;
}

// Staled is the stale scenario's report.
export interface Staled {
  asked: string[];
  after: Found; // once pickup's search landed and pi's late answer too
}

// Emptied is the empty scenario's report.
export interface Emptied {
  every: string; // the heading of / as loaded
  before: Found;
  ms: number;
  after: Found;
}

// Assetted is the asset scenario's report.
export interface Assetted {
  id: string; // the asset page's
  before: Found;
  ms: number;
  after: Found;
  back: Found;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Typed | Paused | Entered | Staled | Emptied | Assetted | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

async function loadPickup(page: Page): Promise<Found> {
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  await headed(page, "^10 found$");
  return read(page);
}

async function typeScenario(page: Page): Promise<Typed> {
  const before = await loadPickup(page);
  const words = asked(page);
  await retype(page, "door");
  const ms = await followed(page, "door");
  await headed(page, "^3 found$");
  await page.waitForTimeout(500);
  const after = await read(page);
  const typed = [...words];
  await back(page);
  await headed(page, "^10 found$");
  return { before, ms, asked: typed, after, back: await read(page) };
}

async function pauseScenario(page: Page): Promise<Paused> {
  const before = await loadPickup(page);
  await retype(page, "do");
  const paused = await followed(page, "do");
  await page.waitForTimeout(400);
  await typeOn(page, "or");
  await followed(page, "door");
  await headed(page, "^3 found$");
  await page.waitForTimeout(300);
  const typed = await read(page);
  await page.locator('button.tab[data-kind="audio"]').click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("kind") === "audio");
  await page.waitForTimeout(300);
  const tabbed = await read(page);
  await page.locator(FIND).click();
  await page.keyboard.press("End");
  await typeOn(page, "s");
  await followed(page, "doors");
  await page.waitForTimeout(400);
  const again = await read(page);
  const backs: string[] = [];
  const backValues: string[] = [];
  for (let i = 0; i < 3; i++) {
    await back(page);
    const r = await read(page);
    backs.push(r.url);
    backValues.push(r.value);
  }
  return { before, paused, typed, tabbed, again, backs, backValues };
}

async function enterScenario(page: Page): Promise<Entered> {
  const before = await loadPickup(page);
  const words = asked(page);
  await retype(page, "door", 0);
  await page.keyboard.press("Enter");
  const at = await read(page);
  await headed(page, "^3 found$");
  await page.waitForTimeout(500);
  const entered = await read(page);
  const doorAsked = words.filter((w) => w === "door").length;
  await page.keyboard.press("End");
  await typeOn(page, "s");
  await followed(page, "doors");
  await page.waitForTimeout(400);
  const burst = await read(page);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  const committed = await read(page);
  await back(page);
  return { before, at, doorAsked, entered, burst, committed, back: await read(page) };
}

async function staleScenario(page: Page): Promise<Staled> {
  await page.goto(url + "/");
  await headed(page, "assets$");
  await page.route("**/api/search?*", async (route) => {
    const u = new URL(route.request().url());
    if (u.searchParams.get("q") === "pi" && !u.searchParams.has("after")) await new Promise((ok) => setTimeout(ok, 1_200));
    await route.continue().catch(() => undefined);
  });
  const words = asked(page);
  const slow = page.waitForRequest((r) => new URL(r.url()).searchParams.get("q") === "pi", { timeout: 3_000 });
  await retype(page, "pi");
  await slow.catch(() => undefined);
  await typeOn(page, "ckup");
  await followed(page, "pickup");
  await headed(page, "^10 found$");
  await page.waitForTimeout(1_500);
  return { asked: [...words], after: await read(page) };
}

async function emptyScenario(page: Page): Promise<Emptied> {
  await page.goto(url + "/");
  await headed(page, "assets$");
  const every = (await read(page)).heading;
  const before = await loadPickup(page);
  await retype(page, "");
  const ms = await followed(page, "");
  await headed(page, "assets$");
  await page.waitForTimeout(300);
  return { every, before, ms, after: await read(page) };
}

async function assetScenario(page: Page): Promise<Assetted> {
  const id = await idOf(url, "door", "assets/kenney.zip", "Sprites/door_open.png");
  await openAsset(page, url, id);
  const before = await read(page);
  await page.locator(FIND).click();
  await typeOn(page, "pickup");
  const ms = await followed(page, "pickup");
  await tiles(page, 10).catch(() => undefined);
  await page.waitForTimeout(300);
  const after = await read(page);
  await back(page);
  return { id, before, ms, after, back: await read(page) };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  type: typeScenario, pause: pauseScenario, enter: enterScenario, stale: staleScenario, empty: emptyScenario, asset: assetScenario,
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
