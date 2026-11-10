// spot_drive.ts: the grid keeps its place (decisions/0021): each kind tab keeps its
// spot (its scroll and its selected slot) while the query is the same, a
// tab switch carries the selected asset to the new tab when that tab holds
// it, and back from an asset puts the focus on its slot. steered in the
// chromium headless shell through playwright-core, pinned in the import
// (decisions/0009), through one scenario, at the figma frames' size; prints
// one json report on stdout. spot.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/spot_drive.ts <url> <scenario>
//
// the page, beyond screen_drive.ts's and pack_page.ts's maps:
//
//	.grid                              the one scroller of the page
//	  .tile[data-id][data-index]       a slot; .selected the selected one
//	button.tab[data-kind]              a click is a new history entry
//	aside.side section.chosen[data-id] the selected asset, on the search
//
// scenarios, on gen's root (grid.zip: 8,000 png, 1,500 wav, 500 ttf, the
// "cell" assets, in that order):
//
//	tabs   /?q=cell: all scrolled and an image picked; audio; all; back and
//	       forward; image; audio and a sound picked; image; audio; enter
//	       and escape; then the words wav, and cell again, from find
//	carry  /?q=cell: a wav deep in all picked; audio; → ; all
//	pack   /p/<grid.zip>: as tabs, shorter; enter and escape from image
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { viewport, watch } from "./asset_page";
import { openPack } from "./pack_page";

const gridKey = "assets/grid.zip";

// Spot is the grid as read after a step.
export interface Spot {
  url: string; // pathname + search
  scroll: number; // .grid's scrollTop
  selected: string[]; // .tile.selected data-ids
  index: number; // the selected tile's data-index, -1 when none
  inView: boolean; // the selected tile lies whole inside .grid's box
  chosen: string; // section.chosen's data-id, "" when none
  focused: string; // the data-id of the tile holding the focus, "" when none does
}

// Tabbed is the tabs scenario's report.
export interface Tabbed {
  image: string; // the image picked in all
  sound: string; // the sound picked in audio
  all: Spot; // all, scrolled and the image picked
  audioFresh: Spot; // the audio tab, first shown
  audioScroll: number; // where audio was scrolled then
  allAgain: Spot; // all after audio
  back: Spot; // the browser's back from there: audio
  forward: Spot; // and forward again: all
  imageCarried: Spot; // the image tab after all
  audioAgain: Spot; // the audio tab after image
  audio: Spot; // audio, the sound picked
  imageKept: Spot; // the image tab after that
  audioKept: Spot; // the audio tab after image
  fromAsset: Spot; // escape from the sound's page, opened by enter
  arrowed: Spot; // ArrowRight then
  wav: Spot; // the words wav from find, on the audio tab
  wavAll: Spot; // its all tab
  cell: Spot; // the words cell from find again, on all
}

// Carried is the carry scenario's report.
export interface Carried {
  wav: string; // the wav picked deep in all
  all: Spot;
  audio: Spot; // the audio tab after all
  next: string; // the sound ArrowRight selects in audio
  arrowed: Spot;
  allAgain: Spot; // all after audio
}

// Packed is the pack scenario's report.
export interface Packed {
  image: string;
  all: Spot;
  audioFresh: Spot;
  audioScroll: number;
  allAgain: Spot;
  imageCarried: Spot;
  fromAsset: Spot;
  arrowed: Spot;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Tabbed | Carried | Packed | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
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
      scroll: grid?.scrollTop ?? -1,
      selected: sel.map((e) => e.getAttribute("data-id") ?? ""),
      index: first === undefined ? -1 : Number(first.getAttribute("data-index") ?? "-1"),
      inView,
      chosen: document.querySelector("aside.side section.chosen")?.getAttribute("data-id") ?? "",
      focused: focus instanceof HTMLElement && focus.matches(".tile[data-id]") ? (focus.getAttribute("data-id") ?? "") : "",
    };
  });
}

// Want is what settle waits for; it reads the spot whether it came or not,
// so a test fails on what the page showed, not on a timeout.
interface Want {
  kind?: string; // the url's kind, "" for all
  count: number; // the .count's whole number: the tab's total
  scroll?: number;
  selected?: string; // "" for none
  wait?: number; // ms; 3 s when left out
}

async function settle(page: Page, want: Want): Promise<Spot> {
  await page
    .waitForFunction(
      (w) => {
        const kind = new URLSearchParams(location.search).get("kind") ?? "";
        if (w.kind !== undefined && kind !== w.kind) return false;
        const count = document.querySelector(".count")?.textContent ?? "";
        if (!new RegExp(`(^|[^\\d,])${w.count}([^\\d,]|$)`).test(count)) return false;
        if (document.querySelector(".tile[data-id]") === null) return false;
        const grid = document.querySelector(".grid");
        if (w.scroll !== undefined && Math.abs((grid?.scrollTop ?? -1) - w.scroll) > 1) return false;
        const sel = document.querySelector(".tile.selected")?.getAttribute("data-id") ?? "";
        if (w.selected === undefined) return true;
        // the search's side shows the selected asset once its pack is read.
        const chosen = document.querySelector("aside.side section.chosen")?.getAttribute("data-id") ?? "";
        return sel === w.selected && (location.pathname.startsWith("/p/") || chosen === w.selected);
      },
      { ...want, count: want.count.toLocaleString("en-US") },
      { timeout: want.wait ?? 3_000 },
    )
    .catch(() => undefined);
  // what lands after the wait (a late scroll, a late selection) shows too.
  await page.waitForTimeout(200);
  return spotOf(page);
}

// scrollTo scrolls .grid to top and waits for its tiles to be drawn.
async function scrollTo(page: Page, top: number): Promise<number> {
  await page.evaluate((top) => {
    const g = document.querySelector(".grid");
    if (g !== null) g.scrollTop = top;
  }, top);
  await page.waitForTimeout(300);
  return page.evaluate(() => document.querySelector(".grid")?.scrollTop ?? -1);
}

// pickVisible clicks the first tile lying whole in .grid's box, past skip
// of them, and says its id.
async function pickVisible(page: Page, skip = 0): Promise<string> {
  const id = await page.evaluate((skip) => {
    const grid = document.querySelector(".grid");
    if (grid === null) return "";
    const g = grid.getBoundingClientRect();
    const whole = [...document.querySelectorAll(".tile[data-id]")]
      .filter((t) => {
        const r = t.getBoundingClientRect();
        return r.top >= g.top && r.bottom <= g.bottom;
      })
      .sort((a, b) => Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index")));
    return whole[skip]?.getAttribute("data-id") ?? "";
  }, skip);
  if (id === "") throw new Error(`no tile lies whole in the grid at ${await page.evaluate(() => location.href)}`);
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.waitForSelector(`.tile.selected[data-id="${id}"]`);
  return id;
}

async function tab(page: Page, kind: string): Promise<void> {
  await page.locator(`button.tab[data-kind="${kind}"]`).click();
}

// openAndBack blurs what has the focus, opens the selected slot with
// enter, and leaves its page with escape. with id not selected, enter
// opens nothing and the spot read after shows it.
async function openAndBack(page: Page, id: string): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");
  const opened = await page.waitForSelector(`section.asset[data-id="${id}"]`, { timeout: 3_000 }).then(() => true, () => false);
  if (!opened) return;
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !location.pathname.startsWith("/a/"));
}

async function find(page: Page, words: string): Promise<void> {
  const bar = page.locator('input[type="search"]');
  await bar.fill(words);
  await bar.press("Enter");
}

async function tabsScenario(page: Page): Promise<Tabbed> {
  await page.goto(url + "/?q=cell");
  await settle(page, { count: 10_000 });
  await scrollTo(page, 2_000);
  const image = await pickVisible(page, 3);
  const all = await spotOf(page);
  await tab(page, "audio");
  const audioFresh = await settle(page, { kind: "audio", count: 1_500, scroll: 0, selected: "" });
  const audioScroll = await scrollTo(page, 1_000);
  await tab(page, "all");
  const allAgain = await settle(page, { kind: "", count: 10_000, scroll: all.scroll, selected: image });
  await shot(page, "all-again");
  await page.goBack();
  const back = await settle(page, { kind: "audio", count: 1_500, scroll: audioScroll, selected: "" });
  await page.goForward();
  const forward = await settle(page, { kind: "", count: 10_000, scroll: all.scroll, selected: image });
  await tab(page, "image");
  const imageCarried = await settle(page, { kind: "image", count: 8_000, selected: image });
  await shot(page, "image-carried");
  await tab(page, "audio");
  const audioAgain = await settle(page, { kind: "audio", count: 1_500, scroll: audioScroll, selected: "" });
  const sound = await pickVisible(page, 2);
  const audio = await spotOf(page);
  await tab(page, "image");
  const imageKept = await settle(page, { kind: "image", count: 8_000, scroll: imageCarried.scroll, selected: image });
  await tab(page, "audio");
  const audioKept = await settle(page, { kind: "audio", count: 1_500, scroll: audio.scroll, selected: sound });
  await openAndBack(page, sound);
  const fromAsset = await settle(page, { kind: "audio", count: 1_500, scroll: audio.scroll, selected: sound });
  await shot(page, "from-asset");
  await page.keyboard.press("ArrowRight");
  const arrowed = await spotOf(page);
  await find(page, "wav");
  const wav = await settle(page, { kind: "audio", count: 1_504, scroll: 0, selected: "" });
  await tab(page, "all");
  const wavAll = await settle(page, { kind: "", count: 1_504, scroll: 0, selected: "" });
  await find(page, "cell");
  const cell = await settle(page, { kind: "", count: 10_000, scroll: 0, selected: "" });
  return { image, sound, all, audioFresh, audioScroll, allAgain, back, forward, imageCarried, audioAgain, audio, imageKept, audioKept, fromAsset, arrowed, wav, wavAll, cell };
}

// columns is how many tiles the grid's first row holds.
async function columns(page: Page): Promise<number> {
  return page.evaluate(() => [...document.querySelectorAll(".tile[data-index]")].filter((t) => (t as HTMLElement).style.top === "0px").length);
}

async function carryScenario(page: Page): Promise<Carried> {
  await page.goto(url + "/?q=cell");
  await settle(page, { count: 10_000 });
  const cols = await columns(page);
  if (cols === 0) throw new Error("the grid's first row holds no tile");
  // cell_08500.wav: index 8,500 of all, 500 of audio, both past a first page.
  const deep = 8_500;
  await scrollTo(page, Math.floor(deep / cols) * (152 + 16) - 200);
  await page.waitForSelector(`.tile[data-index="${deep}"]`, { timeout: 10_000 });
  const wav = (await page.locator(`.tile[data-index="${deep}"]`).getAttribute("data-id")) ?? "";
  await page.locator(`.tile[data-id="${wav}"]`).click();
  const all = await spotOf(page);
  await tab(page, "audio");
  const audio = await settle(page, { kind: "audio", count: 1_500, selected: wav, wait: 10_000 });
  await shot(page, "carried-audio");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  const arrowed = await spotOf(page);
  const next = arrowed.selected[0] ?? "";
  await tab(page, "all");
  const allAgain = await settle(page, { kind: "", count: 10_000, selected: next, wait: 10_000 });
  await shot(page, "carried-all");
  return { wav, all, audio, next, arrowed, allAgain };
}

async function packScenario(page: Page): Promise<Packed> {
  await openPack(page, url, gridKey);
  await settle(page, { count: 10_000 });
  await scrollTo(page, 2_000);
  const image = await pickVisible(page, 3);
  const all = await spotOf(page);
  await tab(page, "audio");
  const audioFresh = await settle(page, { kind: "audio", count: 1_500, scroll: 0, selected: "" });
  const audioScroll = await scrollTo(page, 1_000);
  await tab(page, "all");
  const allAgain = await settle(page, { kind: "", count: 10_000, scroll: all.scroll, selected: image });
  await tab(page, "image");
  const imageCarried = await settle(page, { kind: "image", count: 8_000, selected: image });
  await shot(page, "pack-image");
  await openAndBack(page, image);
  const fromAsset = await settle(page, { kind: "image", count: 8_000, scroll: imageCarried.scroll, selected: image });
  await page.keyboard.press("ArrowRight");
  const arrowed = await spotOf(page);
  return { image, all, audioFresh, audioScroll, allAgain, imageCarried, fromAsset, arrowed };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { tabs: tabsScenario, carry: carryScenario, pack: packScenario };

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
