// bag_toggle_drive.ts: x puts in the bag or takes out, everywhere
// (docs/design.md): the search's grid, the pack's grid, the asset page and the
// chosen panel, the button saying which. steered in the chromium headless
// shell through playwright-core, pinned in the import (decisions/0009),
// through one scenario, at the figma frames' size; prints one json report
// on stdout. bag_toggle.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/bag_toggle_drive.ts <url> <scenario>
//
// the page, beyond screen_drive.ts's, pack_page.ts's and asset_page.ts's maps:
//
//	button:has(.keycap "x")            the button x does: "put in bag" when
//	                                   the asset is out of the bag, "take
//	                                   out" when in, its keycap x either way
//	section.keys .key ("x")            the legend's x row, the button's verb
//
// scenarios, on gen's root:
//
//	search  /?q=pickup: the gem selected; x, x; its button, twice
//	pack    the town pack: the roof selected; x, x
//	asset   the gem's page: its button, x, x, then a reload
//	chosen  the gem in the bag from /?q=pickup; /?q=door, which lacks it:
//	        its bag slot clicked, x, x
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { idOf, viewport, watch } from "./asset_page";
import { openPack } from "./pack_page";

const pickupKey = "assets/pickup.zip";
const townKey = "assets/town pack.zip";

// Button is the button x does, as shown.
export interface Button {
  verb: string; // its text, its keycap's left out
  cap: string; // its keycap
}

// Bag is the bag as the page shows it after a step.
export interface Bag {
  counter: string; // the bar's bag counter
  selection: string[]; // sessionStorage burk.selection, parsed
  inBag: string[]; // .tile.in-bag data-ids
  slots: string[]; // the side bag's .bag-slot[data-id], on the search
  button: Button | null; // the x button in the scope read, null when none
  legend: string; // what the legend's x row says, "" when it has none
  chosen: string; // section.chosen's data-id, "" when none
}

// Searched is the search scenario's report.
export interface Searched {
  gem: string;
  start: Bag; // nothing selected
  picked: Bag; // the gem selected
  x: Bag; // x
  xAgain: Bag; // x again
  clicked: Bag; // the chosen panel's button
  clickedAgain: Bag;
}

// Packed is the pack scenario's report.
export interface Packed {
  roof: string;
  picked: Bag;
  x: Bag;
  xAgain: Bag;
}

// Assetted is the asset scenario's report.
export interface Assetted {
  gem: string;
  opened: Bag;
  clicked: Bag; // its button
  x: Bag; // x then
  xAgain: Bag;
  reloaded: Bag; // a reload, the gem in the bag
}

// Chosen is the chosen scenario's report.
export interface Chosen {
  gem: string;
  shown: Bag; // the gem's bag slot clicked on /?q=door
  x: Bag;
  xAgain: Bag;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Searched | Packed | Assetted | Chosen | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

const chosenScope = "aside.side section.chosen";
const assetScope = "section.asset aside.side section.asset-pack";

// bagOf reads the bag, the x button inside scope and the legend's x row.
async function bagOf(page: Page, scope: string): Promise<Bag> {
  return page.evaluate((scope) => {
    const ids = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.getAttribute("data-id") ?? "");
    const cap = (e: Element) => (e.querySelector(".keycap")?.textContent ?? "").trim();
    let held: string[] = [];
    try {
      held = JSON.parse(sessionStorage.getItem("burk.selection") ?? "[]") as string[];
    } catch {
      held = ["not json"];
    }
    const b = [...document.querySelectorAll(`${scope} button`)].find((e) => cap(e) === "x");
    const verb = (e: Element) =>
      [...e.childNodes]
        .filter((n) => !(n instanceof Element && n.classList.contains("keycap")))
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
    const row = [...document.querySelectorAll("section.keys .key")].find((k) => cap(k) === "x");
    return {
      counter: (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim(),
      selection: held,
      inBag: ids(".tile.in-bag"),
      slots: ids("aside.side section.bag .bag-slot[data-id]"),
      button: b === undefined ? null : { verb: verb(b), cap: cap(b) },
      legend: row === undefined ? "" : verb(row),
      chosen: document.querySelector("aside.side section.chosen")?.getAttribute("data-id") ?? "",
    };
  }, scope);
}

// counted waits for the bar's counter to read n, then a while for the rest
// to follow, and reads the bag whether it came or not.
async function counted(page: Page, n: number, scope: string): Promise<Bag> {
  await page
    .waitForFunction((n) => (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === String(n), n, { timeout: 3_000 })
    .catch(() => undefined);
  await page.waitForTimeout(250);
  return bagOf(page, scope);
}

async function pressX(page: Page, n: number, scope: string): Promise<Bag> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("x");
  return counted(page, n, scope);
}

// clickX clicks the x button inside scope.
async function clickX(page: Page, n: number, scope: string): Promise<Bag> {
  await page.locator(`${scope} button`).filter({ has: page.locator(".keycap", { hasText: /^x$/ }) }).first().click();
  return counted(page, n, scope);
}

async function chosenIs(page: Page, id: string): Promise<void> {
  await page.waitForSelector(`${chosenScope}[data-id="${id}"]`);
}

async function searchScenario(page: Page): Promise<Searched> {
  const gem = await idOf(url, "pickup_gem_blue", pickupKey, "Sprites/pickup_gem_blue.png");
  await page.goto(url + "/?q=pickup");
  await page.waitForFunction(() => document.querySelectorAll(".tile[data-id]").length === 10);
  const start = await bagOf(page, chosenScope);
  await page.locator(`.tile[data-id="${gem}"]`).click();
  await chosenIs(page, gem);
  const picked = await bagOf(page, chosenScope);
  const x = await pressX(page, 1, chosenScope);
  await shot(page, "search-in");
  const xAgain = await pressX(page, 0, chosenScope);
  const clicked = await clickX(page, 1, chosenScope);
  const clickedAgain = await clickX(page, 0, chosenScope);
  return { gem, start, picked, x, xAgain, clicked, clickedAgain };
}

async function packScenario(page: Page): Promise<Packed> {
  await openPack(page, url, townKey);
  const tile = page.locator("section.pack .tile[data-id]").filter({ has: page.locator(".name", { hasText: "roof.png" }) }).first();
  const roof = (await tile.getAttribute("data-id")) ?? "";
  await tile.click();
  await page.waitForSelector(`section.pack .tile.selected[data-id="${roof}"]`);
  const picked = await bagOf(page, "section.pack");
  const x = await pressX(page, 1, "section.pack");
  await shot(page, "pack-in");
  const xAgain = await pressX(page, 0, "section.pack");
  return { roof, picked, x, xAgain };
}

async function assetScenario(page: Page): Promise<Assetted> {
  const gem = await idOf(url, "pickup_gem_blue", pickupKey, "Sprites/pickup_gem_blue.png");
  await page.goto(`${url}/a/${gem}`);
  await page.waitForSelector(`section.asset[data-id="${gem}"] aside.side section.asset-pack dl.facts dd`);
  const opened = await bagOf(page, assetScope);
  const clicked = await clickX(page, 1, assetScope);
  await shot(page, "asset-in");
  const x = await pressX(page, 0, assetScope);
  const xAgain = await pressX(page, 1, assetScope);
  await page.reload();
  await page.waitForSelector(`section.asset[data-id="${gem}"] aside.side section.asset-pack dl.facts dd`);
  const reloaded = await counted(page, 1, assetScope);
  return { gem, opened, clicked, x, xAgain, reloaded };
}

async function chosenScenario(page: Page): Promise<Chosen> {
  const gem = await idOf(url, "pickup_gem_blue", pickupKey, "Sprites/pickup_gem_blue.png");
  await page.goto(url + "/?q=pickup");
  await page.locator(`.tile[data-id="${gem}"]`).click();
  await chosenIs(page, gem);
  await pressX(page, 1, chosenScope);
  await page.goto(url + "/?q=door");
  await page.waitForSelector(`aside.side section.bag .bag-slot[data-id="${gem}"]`);
  await page.waitForSelector(".tile[data-id]");
  await page.locator(`aside.side section.bag .bag-slot[data-id="${gem}"]`).click();
  await chosenIs(page, gem);
  await page.waitForTimeout(200);
  const shown = await bagOf(page, chosenScope);
  const x = await pressX(page, 0, chosenScope);
  await shot(page, "chosen-out");
  const xAgain = await pressX(page, 1, chosenScope);
  return { gem, shown, x, xAgain };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  search: searchScenario,
  pack: packScenario,
  asset: assetScenario,
  chosen: chosenScenario,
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
