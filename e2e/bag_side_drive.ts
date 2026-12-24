// bag_side_drive.ts: the side's bag stays put and its keys follow the
// chosen panel (docs/design.md, decisions/0020): the bag never moves when a
// slot is selected, a legend's keycap never keeps the focus, the keys act
// on a bag slot the grid lacks, and a take out from the keyboard hands the
// focus on. steered in the chromium headless shell through playwright-core,
// pinned in the import (decisions/0009); prints one json report on stdout.
// bag_side.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/bag_side_drive.ts <url> <scenario>
//
// scenarios, on gen's root, gem and rain.wav in the bag, /?q=pickup:
//
//	place   the bag's top with nothing chosen, then the gem's slot clicked,
//	        rain.wav's bag slot, the longest name's slot
//	keycap  the arrows keycap clicked, then enter on the keyboard
//	keys    rain.wav's bag slot clicked, then space; then enter
//	takeout the gem's take out pressed with enter, then rain.wav's
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { idOf, viewport, watch } from "./asset_page";

// Placed is the place scenario's report: the bag's top after each step.
export interface Placed {
  tops: number[]; // none chosen, the gem, rain.wav from the bag, the longest name
  chosen: string[]; // section.chosen's data-id after each step but the first
}

// Keycapped is the keycap scenario's report.
export interface Keycapped {
  focusedButton: boolean; // a button has the focus after the keycap's click
  first: string; // the first slot's id
  path: string; // location.pathname after enter
}

// Keyed is the keys scenario's report.
export interface Keyed {
  rain: string;
  plays: boolean; // rain.wav plays after space
  path: string; // location.pathname after enter
}

// TakenOut is the takeout scenario's report.
export interface TakenOut {
  rain: string;
  afterGem: string; // the focused element's bag slot id, or its tag
  afterRain: string;
  selection: string;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Placed | Keycapped | Keyed | TakenOut | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

const bagSlot = (id: string) => `aside.side section.bag .bag-slot[data-id="${id}"]`;

async function bagTop(page: Page): Promise<number> {
  await page.waitForTimeout(300);
  return page.evaluate(() => document.querySelector("aside.side section.bag")?.getBoundingClientRect().top ?? -1);
}

async function chosenID(page: Page): Promise<string> {
  return page.evaluate(() => document.querySelector("aside.side section.chosen")?.getAttribute("data-id") ?? "");
}

async function bagged(page: Page): Promise<{ gem: string; rain: string }> {
  const gem = await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const rain = await idOf(url, "rain", "assets/sounds", "rain.wav");
  await page.goto(url + "/");
  await page.evaluate(([gem, rain]) => sessionStorage.setItem("burk.selection", JSON.stringify([gem, rain])), [gem, rain]);
  await page.goto(url + "/?q=pickup");
  await page.waitForFunction(() => document.querySelectorAll(".tile[data-id]").length === 10);
  await page.waitForSelector(`${bagSlot(rain)} .icon`);
  return { gem, rain };
}

async function placeScenario(page: Page): Promise<Placed> {
  const { gem, rain } = await bagged(page);
  const tops = [await bagTop(page)];
  const chosen: string[] = [];
  await page.locator(`.tile[data-id="${gem}"]`).click();
  tops.push(await bagTop(page));
  chosen.push(await chosenID(page));
  await page.locator(bagSlot(rain)).click();
  tops.push(await bagTop(page));
  chosen.push(await chosenID(page));
  const longest = await page.evaluate(() => {
    const ts = [...document.querySelectorAll(".tile[data-id]")];
    ts.sort((a, b) => (b.getAttribute("title") ?? "").length - (a.getAttribute("title") ?? "").length);
    return ts[0]?.getAttribute("data-id") ?? "";
  });
  await page.locator(`.tile[data-id="${longest}"]`).click();
  tops.push(await bagTop(page));
  chosen.push(await chosenID(page));
  if (shots !== "") await page.screenshot({ path: join(shots, "place.png") });
  return { tops, chosen };
}

async function keycapScenario(page: Page): Promise<Keycapped> {
  await bagged(page);
  const first = await page.evaluate(() => document.querySelector('.tile[data-index="0"]')?.getAttribute("data-id") ?? "");
  const caps = page.locator("aside.side section.keys .key .keycap");
  const texts = (await caps.allTextContents()).map((t) => t.trim());
  await caps.nth(texts.indexOf("arrows")).click();
  await page.waitForTimeout(250);
  const focusedButton = await page.evaluate(() => document.activeElement instanceof HTMLButtonElement);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.pathname !== "/", null, { timeout: 2_000 }).catch(() => undefined);
  return { focusedButton, first, path: await page.evaluate(() => location.pathname) };
}

async function keysScenario(page: Page): Promise<Keyed> {
  const { rain } = await bagged(page);
  await page.locator(bagSlot(rain)).click();
  await page.waitForSelector(`aside.side section.chosen[data-id="${rain}"]`);
  await page.keyboard.press(" ");
  const plays = await page
    .waitForFunction((id) => [...document.querySelectorAll("audio")].some((a) => !a.paused && a.currentSrc.endsWith(`/raw/${id}`)), rain, { timeout: 3_000 })
    .then(() => true, () => false);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.pathname !== "/", null, { timeout: 2_000 }).catch(() => undefined);
  return { rain, plays, path: await page.evaluate(() => location.pathname) };
}

async function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const a = document.activeElement;
    return a?.closest(".bag-slot")?.getAttribute("data-id") ?? a?.tagName.toLowerCase() ?? "";
  });
}

async function takeoutScenario(page: Page): Promise<TakenOut> {
  const { gem, rain } = await bagged(page);
  await page.locator(`${bagSlot(gem)} button.take-out`).focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  const afterGem = await focused(page);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
  const afterRain = await focused(page);
  const selection = await page.evaluate(() => sessionStorage.getItem("burk.selection") ?? "");
  return { rain, afterGem, afterRain, selection };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  place: placeScenario,
  keycap: keycapScenario,
  keys: keysScenario,
  takeout: takeoutScenario,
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
