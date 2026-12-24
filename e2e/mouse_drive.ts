// mouse_drive.ts: the mouse does what the keys do (docs/design.md): a double
// click opens a slot, a slot is a link the browser opens in a new tab, and
// the side bag's slots select, open and take out. steered in the chromium
// headless shell through playwright-core, pinned in the import
// (decisions/0009), through one scenario, at the figma frames' size; prints
// one json report on stdout. mouse.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/mouse_drive.ts <url> <scenario>
//
// the page, beyond screen_drive.ts's map:
//
//	a.tile[data-id][href="/a/<id>"]    a slot is a link: a plain click
//	                                   selects, ctrl or middle click opens
//	                                   a new tab, a double click opens
//	aside.side section.bag
//	  .bag-slot[data-id]               a click selects its asset in the
//	                                   grid, or shows it in section.chosen
//	                                   when the grid lacks it; a double
//	                                   click opens it
//	    button.take-out                takes it out of the bag; shown
//	                                   without hover, in a corner, clear
//	                                   of the slot's centre
//
// scenarios, on gen's root:
//
//	double  a double click on pickup's gem (/?q=pickup), on the town pack's
//	        roof (/p/<town>), on the gem's slot in the side bag (/?q=door)
//	links   /?q=pickup's slots; a plain, a ctrl and a middle click; the
//	        town pack's slots
//	bag     gem and rain.wav in the bag, /?q=pickup: the take-outs, a click
//	        on each bag slot, then the gem taken out
import { chromium, type BrowserContext, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { bagCount, idOf, viewport, watch } from "./asset_page";
import { openPack, packPage } from "./pack_page";

const townKey = "assets/town pack.zip";

// Opened is where a double click led.
export interface Opened {
  id: string; // the asset double clicked
  path: string; // location.pathname a while after
}

// Doubled is the double scenario's report.
export interface Doubled {
  search: Opened;
  pack: Opened;
  bag: Opened;
}

// Slot is one grid slot as shown.
export interface Slot {
  id: string;
  tag: string; // its tagName, lower case
  href: string;
}

// Tabbed is a click that may open a tab.
export interface Tabbed {
  id: string;
  newTab: string; // the new tab's pathname, "" when none opened
  newTabShows: string; // its section.asset's data-id, "" when none
  stays: string; // the first page's pathname + search after
  pages: number; // pages open in the context after, the new tab closed
}

// Linked is the links scenario's report.
export interface Linked {
  slots: Slot[]; // /?q=pickup's
  plain: Tabbed & { selected: string[] }; // .tile.selected ids after a plain click
  ctrl: Tabbed;
  middle: Tabbed;
  packSlots: Slot[]; // the town pack's
}

// BagSide is the side as the bag scenario reads it.
export interface BagSide {
  selected: string[]; // .tile.selected ids
  chosen: string; // section.chosen's data-id, "" when none
  chosenName: string; // its h2
  url: string; // pathname + search
}

// Bagged is the bag scenario's report.
export interface Bagged {
  gem: string;
  rain: string;
  takeOuts: string[]; // the data-id of each .bag-slot holding a button.take-out
  takeOutsShown: boolean; // each visible, opacity not 0, before the mouse came near
  gemClicked: BagSide;
  rainClicked: BagSide;
  takenOut: {
    counter: string; // the bar's bag counter
    selection: string; // sessionStorage burk.selection
    folders: string; // sessionStorage burk.folders
    slots: string[]; // the bag's .bag-slot[data-id]
    gemInBag: boolean; // the gem's tile still .in-bag
    url: string;
  };
}

export interface Report {
  errors: string[];
  failure: string;
  result: Doubled | Linked | Bagged | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

const here = (page: Page) => page.evaluate(() => location.pathname + location.search);

// tiles waits for n slots in the grid.
async function tiles(page: Page, n: number): Promise<void> {
  await page.waitForFunction((n) => document.querySelectorAll(".tile[data-id]").length === n, n);
}

// pathAfter is location.pathname once it leaves from, or a while later.
async function pathAfter(page: Page, from: string): Promise<string> {
  await page.waitForFunction((from) => location.pathname !== from, from, { timeout: 2_000 }).catch(() => undefined);
  return page.evaluate(() => location.pathname);
}

async function doubleScenario(page: Page): Promise<Doubled> {
  const gem = await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const roof = await idOf(url, "roof", townKey, "Tiles/roof.png");
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  await page.locator(`.tile[data-id="${gem}"]`).dblclick();
  const search = { id: gem, path: await pathAfter(page, "/") };
  await openPack(page, url, townKey);
  await page.locator(`section.pack .tile[data-id="${roof}"]`).dblclick();
  const pack = { id: roof, path: await pathAfter(page, packPage(townKey)) };
  await page.evaluate((gem) => sessionStorage.setItem("burk.selection", JSON.stringify([gem])), gem);
  await page.goto(url + "/?q=door");
  await page.waitForSelector(`aside.side section.bag .bag-slot[data-id="${gem}"]`);
  await page.locator(`aside.side section.bag .bag-slot[data-id="${gem}"]`).dblclick();
  const bag = { id: gem, path: await pathAfter(page, "/") };
  return { search, pack, bag };
}

async function slotsOf(page: Page, scope: string): Promise<Slot[]> {
  return page.locator(`${scope} .tile[data-id]`).evaluateAll((els) =>
    els.map((e) => ({ id: e.getAttribute("data-id") ?? "", tag: e.tagName.toLowerCase(), href: e.getAttribute("href") ?? "" })),
  );
}

// tabbed clicks id's slot as click does and reads what opened.
async function tabbed(page: Page, context: BrowserContext, id: string, click: () => Promise<void>): Promise<Tabbed> {
  const opened = context.waitForEvent("page", { timeout: 3_000 }).catch(() => null);
  await click();
  const tab = await opened;
  let newTab = "";
  let newTabShows = "";
  if (tab !== null) {
    await tab.waitForLoadState();
    newTab = new URL(tab.url()).pathname;
    newTabShows = await tab
      .waitForSelector("section.asset[data-id]", { timeout: 3_000 })
      .then((el) => el.getAttribute("data-id"))
      .then((v) => v ?? "", () => "");
    await tab.close();
  }
  await page.waitForTimeout(200);
  return { id, newTab, newTabShows, stays: await here(page), pages: context.pages().length };
}

async function linksScenario(page: Page): Promise<Linked> {
  const context = page.context();
  const id = (name: string) => idOf(url, name, "assets/pickup.zip", `Sprites/${name}.png`);
  const [gem, coin, heart] = await Promise.all([id("pickup_gem_blue"), id("pickup_coin"), id("pickup_heart")]);
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  const slots = await slotsOf(page, "main");
  const slot = (id: string) => page.locator(`.tile[data-id="${id}"]`);
  const plainTab = await tabbed(page, context, gem, () => slot(gem).click());
  const selected = await page.locator(".tile.selected").evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? ""));
  const ctrl = await tabbed(page, context, coin, () => slot(coin).click({ modifiers: ["ControlOrMeta"] }));
  const middle = await tabbed(page, context, heart, () => slot(heart).click({ button: "middle" }));
  await shot(page, "links");
  await openPack(page, url, townKey);
  return { slots, plain: { ...plainTab, selected }, ctrl, middle, packSlots: await slotsOf(page, "section.pack") };
}

async function bagSide(page: Page): Promise<BagSide> {
  await page.waitForTimeout(300);
  const side = await page.evaluate(() => ({
    selected: [...document.querySelectorAll(".tile.selected")].map((e) => e.getAttribute("data-id") ?? ""),
    chosen: document.querySelector("aside.side section.chosen")?.getAttribute("data-id") ?? "",
    chosenName: (document.querySelector("aside.side section.chosen h2")?.textContent ?? "").trim(),
  }));
  return { ...side, url: await here(page) };
}

async function bagScenario(page: Page): Promise<Bagged> {
  const gem = await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const rain = await idOf(url, "rain", "assets/sounds", "rain.wav");
  await page.goto(url + "/");
  await page.evaluate(([gem, rain]) => {
    sessionStorage.setItem("burk.selection", JSON.stringify([gem, rain]));
    sessionStorage.setItem("burk.folders", JSON.stringify({ [gem]: "items", [rain]: "sfx" }));
  }, [gem, rain]);
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  await page.waitForSelector(`aside.side section.bag .bag-slot[data-id="${rain}"]`);
  await page.waitForTimeout(300);
  const takeOuts = await page.evaluate(() => {
    const slots = [...document.querySelectorAll("aside.side section.bag .bag-slot[data-id]")];
    const held = slots.filter((s) => s.querySelector("button.take-out") !== null);
    const shown = held.length > 0 && held.every((s) => {
      const b = s.querySelector("button.take-out") as HTMLElement;
      const st = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      return st.visibility === "visible" && st.display !== "none" && Number(st.opacity) > 0 && r.width > 0 && r.height > 0;
    });
    return { ids: held.map((s) => s.getAttribute("data-id") ?? ""), shown };
  });
  await shot(page, "bag");
  const bagSlot = (id: string) => page.locator(`aside.side section.bag .bag-slot[data-id="${id}"]`);
  await bagSlot(gem).click();
  const gemClicked = await bagSide(page);
  await bagSlot(rain).click();
  const rainClicked = await bagSide(page);
  await shot(page, "bag-rain");
  const out = bagSlot(gem).locator("button.take-out");
  if ((await out.count()) > 0) await out.click();
  await page.waitForTimeout(300);
  const takenOut = await page.evaluate((gem) => ({
    selection: sessionStorage.getItem("burk.selection") ?? "",
    folders: sessionStorage.getItem("burk.folders") ?? "",
    slots: [...document.querySelectorAll("aside.side section.bag .bag-slot[data-id]")].map((s) => s.getAttribute("data-id") ?? ""),
    gemInBag: document.querySelector(`.tile[data-id="${gem}"]`)?.classList.contains("in-bag") ?? false,
  }), gem);
  return { gem, rain, takeOuts: takeOuts.ids, takeOutsShown: takeOuts.shown, gemClicked, rainClicked, takenOut: { ...takenOut, counter: await bagCount(page), url: await here(page) } };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { double: doubleScenario, links: linksScenario, bag: bagScenario };

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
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
