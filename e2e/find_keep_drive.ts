// find_keep_drive.ts: what search as you type keeps and what it drops:
// keys typed go to find, not the grid, and a landed search moves neither
// the focus nor the caret; the active kind tab, the tag and, for the pack
// select, the words not yet searched are kept; a new query starts at the
// top with nothing selected. steered in the chromium headless shell through
// playwright-core, pinned in the import (decisions/0009); prints one json
// report on stdout. find_keep.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> bun run e2e/find_keep_drive.ts <url> <scenario>
//
// scenarios, on gen's root (the pickup pack tagged collectible by the test;
// find_page.ts types GAP ms apart):
//
//	focus  /?q=pickup: slot 0 picked; find clicked, → and ↓; "s" typed at
//	       the end, landed; ← and "x", landed
//	kind   /?q=pickup&kind=image: find retyped "door"
//	pack   /: "pickup" typed at once, then the pack select set to pickup.zip
//	tag    /?q=pickup&tag=collectible: " coin" typed on; the tag mark clicked
//	fresh  /?q=cell: scrolled and a slot picked; find retyped "wav"
import { chromium, type Page } from "playwright-core@1.56.1";
import { viewport, watch } from "./asset_page";
import { FIND, followed, headed, read, retype, tiles, typeOn, type Found } from "./find_page";

// Focused is the focus scenario's report.
export interface Focused {
  picked: Found; // slot 0 selected
  arrowed: Found; // after find's click, → and ↓
  landed: Found; // after "s", its search landed
  after: Found; // after ← and "x", its search landed
}

// Kinded is the kind scenario's report.
export interface Kinded {
  ms: number;
  after: Found;
}

// Packed is the pack scenario's report.
export interface Packed {
  at: Found; // read at once after the select's change
  after: Found; // once the search landed, and a pause after
}

// Tagged is the tag scenario's report.
export interface Tagged {
  ms: number;
  typed: Found;
  cleared: Found; // after the mark's click
}

// Freshed is the fresh scenario's report.
export interface Freshed {
  picked: Found; // scrolled, a slot selected
  after: Found; // once wav's search landed
}

export interface Report {
  errors: string[];
  failure: string;
  result: Focused | Kinded | Packed | Tagged | Freshed | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

async function focusScenario(page: Page): Promise<Focused> {
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  await page.locator('.tile[data-index="0"]').click();
  await page.waitForSelector('.tile.selected[data-index="0"]');
  const picked = await read(page);
  await page.locator(FIND).click();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  const arrowed = await read(page);
  await typeOn(page, "s");
  await followed(page, "pickups");
  await page.waitForTimeout(400);
  const landed = await read(page);
  await page.keyboard.press("ArrowLeft");
  await typeOn(page, "x");
  await followed(page, "pickupxs");
  await page.waitForTimeout(400);
  return { picked, arrowed, landed, after: await read(page) };
}

async function kindScenario(page: Page): Promise<Kinded> {
  await page.goto(url + "/?q=pickup&kind=image");
  await tiles(page, 4);
  await retype(page, "door");
  const ms = await followed(page, "door");
  await headed(page, "found$");
  await page.waitForTimeout(400);
  return { ms, after: await read(page) };
}

async function packScenario(page: Page): Promise<Packed> {
  await page.goto(url + "/");
  await headed(page, "assets$");
  await page.waitForFunction(() => document.querySelectorAll("select.pack-filter option").length > 1);
  await page.locator(FIND).click();
  await typeOn(page, "pickup", 0);
  await page.locator("select.pack-filter").selectOption("assets/pickup.zip");
  const at = await read(page);
  await headed(page, "^10 found$");
  await page.waitForTimeout(600);
  return { at, after: await read(page) };
}

async function tagScenario(page: Page): Promise<Tagged> {
  await page.goto(url + "/?q=pickup&tag=collectible");
  await page.waitForSelector('.tag-mark[data-tag="collectible"]');
  await tiles(page, 10);
  await page.locator(FIND).click();
  await page.keyboard.press("End");
  await typeOn(page, " coin");
  const ms = await followed(page, "pickup coin");
  await headed(page, "found$");
  await page.waitForTimeout(400);
  const typed = await read(page);
  await page.locator('.tag-mark[data-tag="collectible"]').click();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has("tag"));
  await page.waitForTimeout(400);
  return { ms, typed, cleared: await read(page) };
}

async function freshScenario(page: Page): Promise<Freshed> {
  await page.goto(url + "/?q=cell");
  await headed(page, "^10,000 found$");
  await page.waitForSelector(".tile[data-index]");
  await page.evaluate(() => {
    const g = document.querySelector(".grid");
    if (g !== null) g.scrollTop = 3_000;
  });
  await page.waitForTimeout(300);
  const id = await page.evaluate(() => {
    const g = document.querySelector(".grid");
    const top = (g?.getBoundingClientRect().top ?? 0) + 20;
    const t = [...document.querySelectorAll(".tile[data-id]")].find((e) => e.getBoundingClientRect().top >= top);
    return t?.getAttribute("data-id") ?? "";
  });
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.waitForSelector(`.tile.selected[data-id="${id}"]`);
  const picked = await read(page);
  await retype(page, "wav");
  await followed(page, "wav");
  await headed(page, "^1,504 found$");
  await page.waitForTimeout(400);
  return { picked, after: await read(page) };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  focus: focusScenario, kind: kindScenario, pack: packScenario, tag: tagScenario, fresh: freshScenario,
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
