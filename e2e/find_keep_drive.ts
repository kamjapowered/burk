// find_keep_drive.ts: what search as you type keeps and what it drops:
// keys typed go to find, not the grid, and a landed search moves neither
// the focus nor the caret; the active kind tab, the tag and, for the pack
// select, the words not yet searched are kept; a new query starts at the
// top with nothing selected. steered in the chromium headless shell through
// playwright-core, locked by bun.lock (decisions/0028); prints one json
// report on stdout. find_keep.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> bun run e2e/find_keep_drive.ts <url> <scenario>
//
// scenarios, on gen's root (the pickup pack tagged collectible by the test;
// find_page.ts types GAP ms apart):
//
//	kind   /?q=pickup&kind=image: find retyped "door"
//	tag    /?q=pickup&tag=collectible: " coin" typed on; the tag mark clicked
//	fresh  /?q=cell: scrolled and a slot picked; find retyped "wav"
import { chromium, type Page } from "playwright-core";
import { viewport, watch } from "./asset_page";
import { FIND, followed, headed, read, retype, tiles, typeOn, type Found } from "./find_page";

// Kinded is the kind scenario's report.
export interface Kinded {
  ms: number;
  after: Found;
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
  result: Kinded | Tagged | Freshed | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

async function kindScenario(page: Page): Promise<Kinded> {
  await page.goto(url + "/?q=pickup&kind=image");
  await tiles(page, 4);
  await retype(page, "door");
  const ms = await followed(page, "door");
  await headed(page, "found$");
  await page.waitForTimeout(400);
  return { ms, after: await read(page) };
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
  kind: kindScenario, tag: tagScenario, fresh: freshScenario,
};

const browser = await chromium.connect(process.env.BURK_BROWSER!);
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
