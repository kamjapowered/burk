// keycap_drive.ts: every keycap in a keys legend is a button that does its
// key (docs/design.md), on the search, the asset page, the pack page and the
// export screen. steered in the chromium headless shell through
// playwright-core, pinned in the import (decisions/0009), through one
// scenario, at the figma frames' size; prints one json report on stdout.
// keycap.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/keycap_drive.ts <url> <scenario>
//
// the legend, as every scenario reads it:
//
//	section.keys .key                  one per key, as before: a keycap,
//	                                   then what the key does
//	  button.keycap[type=button]       the keycap is a button; a click does
//	                                   what its key does there. "arrows"
//	                                   does → (the next slot; the first
//	                                   with none selected)
//
// scenarios, on gen's root:
//
//	search  /?q=pickup: arrows twice, x, /, enter; /?q=rain: a click on
//	        rain.wav, then space
//	asset   pickup's gem loaded: x, then esc; rain.wav's page: space
//	pack    the town pack loaded: arrows twice, x, enter; the sounds pack:
//	        arrows, space; the town pack loaded again: esc
//	export  /export loaded: esc
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { bagCount, idOf, openAsset, viewport, watch } from "./asset_page";
import { openPack } from "./pack_page";

const townKey = "assets/town pack.zip";

// Legend is a keys legend as shown.
export interface Legend {
  caps: string[]; // each .key's .keycap text
  buttons: boolean[]; // whether each is a button[type=button]
}

// Pressed is the grid after an arrows keycap.
export interface Pressed {
  index: string; // the .tile.selected's data-index, "" when none
  id: string; // and its data-id
}

// Searched is the search scenario's report.
export interface Searched {
  legend: Legend;
  arrows: Pressed; // after the first click on arrows
  arrowsAgain: Pressed; // after the second
  x: { counter: string; selection: string };
  slashFocused: boolean; // find has the focus after /
  enter: string; // location.pathname after enter
  rain: string; // rain.wav's id
  space: boolean; // its sound plays after space
}

// Assetted is the asset scenario's report.
export interface Assetted {
  gem: string;
  legend: Legend;
  x: { counter: string; selection: string };
  esc: string; // location.pathname after esc
  soundLegend: Legend;
  space: boolean; // the viewer's audio plays after space
}

// Packed is the pack scenario's report.
export interface Packed {
  legend: Legend;
  arrows: Pressed;
  arrowsAgain: Pressed;
  x: { counter: string; selection: string };
  enter: string;
  rain: string;
  soundsArrows: Pressed;
  space: boolean;
  esc: string;
}

// Exported is the export scenario's report.
export interface Exported {
  legend: Legend;
  esc: string;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Searched | Assetted | Packed | Exported | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function legendOf(page: Page, scope: string): Promise<Legend> {
  await page.waitForSelector(`${scope} section.keys .key .keycap`);
  return page.locator(`${scope} section.keys .key .keycap`).evaluateAll((els) => ({
    caps: els.map((e) => (e.textContent ?? "").trim()),
    buttons: els.map((e) => e instanceof HTMLButtonElement && e.type === "button"),
  }));
}

// press clicks the keycap cap of scope's legend, a while to answer after.
async function press(page: Page, scope: string, cap: string): Promise<void> {
  const caps = page.locator(`${scope} section.keys .key .keycap`);
  const texts = (await caps.allTextContents()).map((t) => t.trim());
  const at = texts.indexOf(cap);
  if (at < 0) throw new Error(`no keycap ${cap} in ${scope}'s legend: ${texts.join(", ")}`);
  await caps.nth(at).click();
  await page.waitForTimeout(250);
}

async function selectedTile(page: Page): Promise<Pressed> {
  return page.evaluate(() => {
    const t = document.querySelector(".tile.selected");
    return { index: t?.getAttribute("data-index") ?? "", id: t?.getAttribute("data-id") ?? "" };
  });
}

async function bagged(page: Page): Promise<{ counter: string; selection: string }> {
  return { counter: await bagCount(page), selection: await page.evaluate(() => sessionStorage.getItem("burk.selection") ?? "") };
}

async function pathAfter(page: Page, from: string): Promise<string> {
  await page.waitForFunction((from) => location.pathname !== from, from, { timeout: 2_000 }).catch(() => undefined);
  return page.evaluate(() => location.pathname);
}

// plays says whether an <audio> matching selector plays id's sound soon.
async function plays(page: Page, selector: string, id: string): Promise<boolean> {
  return page
    .waitForFunction(
      ([selector, id]) => [...document.querySelectorAll<HTMLAudioElement>(selector)].some((a) => !a.paused && a.currentSrc.endsWith(`/raw/${id}`)),
      [selector, id] as const,
      { timeout: 3_000 },
    )
    .then(() => true, () => false);
}

async function searchScenario(page: Page): Promise<Searched> {
  const rain = await idOf(url, "rain", "assets/sounds", "rain.wav");
  await page.goto(url + "/?q=pickup");
  await page.waitForFunction(() => document.querySelectorAll(".tile[data-id]").length === 10);
  const legend = await legendOf(page, "aside.side");
  await press(page, "aside.side", "arrows");
  const arrows = await selectedTile(page);
  await press(page, "aside.side", "arrows");
  const arrowsAgain = await selectedTile(page);
  await press(page, "aside.side", "x");
  const x = await bagged(page);
  await shot(page, "search-x");
  await press(page, "aside.side", "/");
  const slashFocused = await page.evaluate(() => document.activeElement?.matches('input[type="search"]') ?? false);
  await press(page, "aside.side", "enter");
  const enter = await pathAfter(page, "/");
  await page.goto(url + "/?q=rain");
  await page.waitForSelector(`.tile[data-id="${rain}"]`);
  await page.locator(`.tile[data-id="${rain}"]`).click();
  await press(page, "aside.side", "space");
  return { legend, arrows, arrowsAgain, x, slashFocused, enter, rain, space: await plays(page, "audio", rain) };
}

async function assetScenario(page: Page): Promise<Assetted> {
  const gem = await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const rain = await idOf(url, "rain", "assets/sounds", "rain.wav");
  await openAsset(page, url, gem);
  const legend = await legendOf(page, "section.asset aside.side");
  await press(page, "section.asset aside.side", "x");
  const x = await bagged(page);
  await press(page, "section.asset aside.side", "esc");
  const esc = await pathAfter(page, `/a/${gem}`);
  await openAsset(page, url, rain);
  const soundLegend = await legendOf(page, "section.asset aside.side");
  await press(page, "section.asset aside.side", "space");
  const space = await plays(page, "section.asset .viewer audio", rain);
  await shot(page, "asset-space");
  return { gem, legend, x, esc, soundLegend, space };
}

async function packScenario(page: Page): Promise<Packed> {
  const rain = await idOf(url, "rain", "assets/sounds", "rain.wav");
  const side = "section.pack aside.side";
  await openPack(page, url, townKey);
  const legend = await legendOf(page, side);
  await press(page, side, "arrows");
  const arrows = await selectedTile(page);
  await press(page, side, "arrows");
  const arrowsAgain = await selectedTile(page);
  await press(page, side, "x");
  const x = await bagged(page);
  await shot(page, "pack-x");
  await press(page, side, "enter");
  const enter = await pathAfter(page, new URL(page.url()).pathname);
  await openPack(page, url, "assets/sounds");
  await press(page, side, "arrows");
  const soundsArrows = await selectedTile(page);
  await press(page, side, "space");
  const space = await plays(page, "audio", rain);
  await openPack(page, url, townKey);
  const from = new URL(page.url()).pathname;
  await press(page, side, "esc");
  return { legend, arrows, arrowsAgain, x, enter, rain, soundsArrows, space, esc: await pathAfter(page, from) };
}

async function exportScenario(page: Page): Promise<Exported> {
  await page.goto(url + "/export");
  const legend = await legendOf(page, "section.tray");
  await press(page, "section.tray", "esc");
  return { legend, esc: await pathAfter(page, "/export") };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  search: searchScenario,
  asset: assetScenario,
  pack: packScenario,
  export: exportScenario,
};

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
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
