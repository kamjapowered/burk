// spot_seek_drive.ts: a tab switch while the grid still seeks a slot past
// its loaded pages: the pages after the first are held back, so the seek is
// slow enough to act during it. steered in the chromium headless shell
// through playwright-core, pinned in the import (decisions/0009); prints one
// json report on stdout. spot_seek.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> bun run e2e/spot_seek_drive.ts <url> <scenario>
//
// scenarios, on gen's root (grid.zip: 8,000 png, 1,500 wav, 500 ttf):
//
//	switch  image: a deep image picked; audio: a sound picked; image again
//	        (seeking its kept image), all before it lands, then image again
//	click   all: a deep wav picked; audio (seeking it), a slot clicked
//	        before it lands
//	arrow   the same, → pressed instead
//	open    audio: a deep wav picked; all (seeking it), scrolled, a slot
//	        clicked and opened by enter before it lands; escape
//	bag     audio: a sound put in the bag, a deep wav picked; all (seeking
//	        it), scrolled, the bag's slot opened by a double click; escape
import { chromium, type Page } from "playwright-core@1.56.1";
import { viewport, watch } from "./asset_page";

// Seek is what a scenario read.
export interface Seek {
  loading: string; // the .grid-loading line while the seek ran, "" for none
  selected: string[]; // .tile.selected data-ids once it all settled
  index: number; // the selected tile's data-index, -1 for none
  want: string; // the id a scenario wants selected then
  // switch only: the image tab after it, its kept image wanted.
  again: string[];
  againWant: string;
}

// Back is what open and bag read back from the asset opened mid-seek.
export interface Back {
  left: number; // .grid's scrollTop as the asset was opened
  opened: string; // the asset page's data-id
  url: string; // pathname + search after escape
  scroll: number; // .grid's scrollTop then
  selected: string[];
  inView: boolean; // the selected tile lies whole in .grid's box
  focused: string; // the focused tile's data-id, "" for none
  want: string; // the slot open wants selected; "" for bag
  pagesAfter: number; // pages asked (after=) once the asset was opened
}

export interface Report {
  errors: string[];
  failure: string;
  result: Seek | Back | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const HOLD = 700;

// hold delays every page past the first by HOLD ms, from now on.
async function hold(page: Page): Promise<void> {
  await page.route("**/api/search?*", async (route) => {
    if (new URL(route.request().url()).searchParams.has("after")) await new Promise((ok) => setTimeout(ok, HOLD));
    await route.continue();
  });
}

const selectedIDs = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".tile.selected")].map((e) => e.getAttribute("data-id") ?? ""));
const selectedIndex = (page: Page) => page.evaluate(() => Number(document.querySelector(".tile.selected")?.getAttribute("data-index") ?? "-1"));
const loadingLine = (page: Page) => page.evaluate(() => document.querySelector(".grid .grid-loading")?.textContent ?? "");

// tab clicks kind's tab; with count, it waits for the heading to count it.
async function tab(page: Page, kind: string, count = ""): Promise<void> {
  await page.locator(`button.tab[data-kind="${kind}"]`).click();
  await page.waitForFunction(
    ([k, n]) => (new URLSearchParams(location.search).get("kind") ?? "all") === k && (document.querySelector(".count")?.textContent ?? "").includes(n),
    [kind, count],
  );
  await page.waitForTimeout(100);
}

// pickAt scrolls to the tile at index, clicks it and says its id.
async function pickAt(page: Page, index: number): Promise<string> {
  const cols = await page.evaluate(() => [...document.querySelectorAll(".tile[data-index]")].filter((t) => (t as HTMLElement).style.top === "0px").length);
  await page.evaluate((top) => {
    const g = document.querySelector(".grid");
    if (g !== null) g.scrollTop = top;
  }, Math.floor(index / Math.max(1, cols)) * (152 + 16) - 200);
  await page.waitForSelector(`.tile[data-index="${index}"]`, { timeout: 10_000 });
  const id = (await page.locator(`.tile[data-index="${index}"]`).getAttribute("data-id")) ?? "";
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.waitForSelector(`.tile.selected[data-id="${id}"]`);
  return id;
}

// settled waits until id is selected, or the wait ends, and says what is.
async function settled(page: Page, id: string): Promise<string[]> {
  await page.waitForFunction((id) => document.querySelector(".tile.selected")?.getAttribute("data-id") === id, id, { timeout: 10_000 }).catch(() => undefined);
  await page.waitForTimeout(200);
  return selectedIDs(page);
}

async function switchScenario(page: Page): Promise<Seek> {
  await page.goto(url + "/?q=cell");
  await page.waitForSelector(".tile[data-id]");
  await tab(page, "image", "8,000");
  const deep = await pickAt(page, 7_000);
  await tab(page, "audio", "1,500");
  const sound = await pickAt(page, 5);
  await hold(page);
  await tab(page, "image");
  await page.waitForTimeout(250);
  const loading = await loadingLine(page);
  await tab(page, "all");
  const selected = await settled(page, sound);
  const index = await selectedIndex(page);
  await tab(page, "image");
  const again = await settled(page, deep);
  return { loading, selected, index, want: sound, again, againWant: deep };
}

// interrupted picks a wav deep in all, switches to audio, which seeks it,
// and acts before the seek lands; it wants what act selects.
async function interrupted(page: Page, act: (page: Page) => Promise<string>): Promise<Seek> {
  await page.goto(url + "/?q=cell");
  await page.waitForSelector(".tile[data-id]");
  await pickAt(page, 8_500);
  await hold(page);
  await tab(page, "audio");
  await page.waitForSelector('.tile[data-index="3"]');
  await page.waitForTimeout(150);
  const loading = await loadingLine(page);
  const want = await act(page);
  await page.waitForTimeout(HOLD * 3);
  return { loading, selected: await selectedIDs(page), index: await selectedIndex(page), want, again: [], againWant: "" };
}

async function clickScenario(page: Page): Promise<Seek> {
  return interrupted(page, async (p) => {
    const id = (await p.locator('.tile[data-index="3"]').getAttribute("data-id")) ?? "";
    await p.locator(`.tile[data-id="${id}"]`).click();
    return id;
  });
}

async function arrowScenario(page: Page): Promise<Seek> {
  return interrupted(page, async (p) => {
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await p.keyboard.press("ArrowRight");
    return (await p.locator('.tile[data-index="0"]').getAttribute("data-id")) ?? "";
  });
}

// openedMidSeek picks a deep wav on the audio tab (prep may do more there
// first), switches to all, which seeks it, scrolls there and opens an
// asset with open before the seek lands, then escapes back.
async function openedMidSeek(page: Page, prep: (page: Page) => Promise<void>, open: (page: Page) => Promise<string>): Promise<Back> {
  await page.goto(url + "/?q=cell");
  await page.waitForSelector(".tile[data-id]");
  await tab(page, "audio", "1,500");
  await prep(page);
  await pickAt(page, 1_400);
  await hold(page);
  let pagesAfter = 0;
  let opened = false;
  page.on("request", (q) => {
    if (opened && q.url().includes("/api/search") && new URL(q.url()).searchParams.has("after")) pagesAfter++;
  });
  await tab(page, "all");
  await page.evaluate(() => {
    const g = document.querySelector(".grid");
    if (g !== null) g.scrollTop = 1_000;
  });
  await page.waitForTimeout(200);
  const left = await page.evaluate(() => document.querySelector(".grid")?.scrollTop ?? -1);
  const want = await open(page);
  opened = true;
  const shown = await page.waitForSelector("section.asset[data-id]");
  const openedID = (await shown.getAttribute("data-id")) ?? "";
  await page.waitForTimeout(HOLD * 2);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !location.pathname.startsWith("/a/"));
  await page.waitForTimeout(300);
  const read = await page.evaluate(() => {
    const grid = document.querySelector(".grid");
    const sel = [...document.querySelectorAll(".tile.selected")];
    let inView = false;
    if (grid !== null && sel[0] !== undefined) {
      const g = grid.getBoundingClientRect();
      const t = sel[0].getBoundingClientRect();
      inView = t.top >= g.top - 1 && t.bottom <= g.bottom + 1 && t.height > 0;
    }
    const f = document.activeElement;
    return {
      url: location.pathname + location.search,
      scroll: grid?.scrollTop ?? -1,
      selected: sel.map((e) => e.getAttribute("data-id") ?? ""),
      inView,
      focused: f instanceof HTMLElement && f.matches(".tile[data-id]") ? (f.getAttribute("data-id") ?? "") : "",
    };
  });
  return { left, opened: openedID, want, pagesAfter, ...read };
}

async function openScenario(page: Page): Promise<Back> {
  return openedMidSeek(page, async () => {}, async (p) => {
    const id = await p.evaluate(() => {
      const g = document.querySelector(".grid")?.getBoundingClientRect();
      if (g === undefined) return "";
      const whole = [...document.querySelectorAll(".tile[data-id]")].filter((t) => {
        const r = t.getBoundingClientRect();
        return r.top >= g.top && r.bottom <= g.bottom;
      });
      return whole[2]?.getAttribute("data-id") ?? "";
    });
    await p.locator(`.tile[data-id="${id}"]`).click();
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await p.keyboard.press("Enter");
    return id;
  });
}

async function bagScenario(page: Page): Promise<Back> {
  let bagged = "";
  return openedMidSeek(
    page,
    async (p) => {
      bagged = await pickAt(p, 2);
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await p.keyboard.press("x");
      await p.waitForSelector(`aside.side section.bag .bag-slot[data-id="${bagged}"]`);
    },
    async (p) => {
      await p.locator(`aside.side section.bag .bag-slot[data-id="${bagged}"]`).dblclick();
      return "";
    },
  );
}

const scenarios: Record<string, (page: Page) => Promise<Seek | Back>> = {
  switch: switchScenario, click: clickScenario, arrow: arrowScenario, open: openScenario, bag: bagScenario,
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
