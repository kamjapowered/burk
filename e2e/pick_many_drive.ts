// pick_many_drive.ts: picking many (docs/design.md): shift-click and
// shift-arrows pick a range of slots, the side says how many, and x (or
// the picked panel's button) puts them all in the bag or takes them all
// out. steered in the chromium headless shell through playwright-core,
// pinned in the import (decisions/0009), through one scenario, at the
// figma frames' size; prints one json report on stdout. pick_many.test.ts
// runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/pick_many_drive.ts <url> <scenario>
//
// the page, beyond screen_drive.ts's, pack_page.ts's and bag_toggle_drive.ts's maps:
//
//	.tile.selected                     every picked slot
//	aside.side section.picked          while two or more are picked, in
//	  h2                               the chosen panel's place: "n picked"
//	  button (keycap x)                "put in bag" while any is out,
//	                                   "take out" while all are in
//	audio.player                       what space plays
//
// scenarios, on gen's root:
//
//	search  /?q=pickup's slots by index s0…s9: s1, shift s3, shift → ;
//	        x; s0, shift s2 (mixed), its button; x; →; shift ← ←, esc;
//	        shift →, enter, back; the ogg picked last, space; the gem
//	        picked last, the image tab
//	pack    the town pack: its slots t0, shift t2; x; esc
import { chromium, type BrowserContext, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { viewport, watch } from "./asset_page";
import { openPack } from "./pack_page";

const townKey = "assets/town pack.zip";

// Picks is the grid and the side as a step leaves them.
export interface Picks {
  selected: string[]; // .tile.selected data-ids, by data-index
  picked: string; // section.picked's h2, "" when none
  button: string; // its x button's verb, its keycap left out; "" when none
  legend: string; // the keys' x row
  chosen: string; // section.chosen's data-id, "" when none
  url: string; // pathname + search
}

// Bagged is the bag after an x.
export interface Bagged {
  counter: string; // the bar's bag counter
  selection: string[]; // burk.selection, parsed
  inBag: string[]; // .tile.in-bag data-ids, by data-index
  slots: string[]; // the side bag's .bag-slot[data-id], on the search
}

// Searched is the search scenario's report.
export interface Searched {
  ids: string[]; // the slots' data-ids, by data-index
  windowed: boolean; // the shift-click opened a new window
  shiftClicked: Picks; // s1, then shift s3
  shiftArrowed: Picks; // then shift →
  x: Bagged & Picks; // then x: s1…s4 in
  mixed: Picks; // s0, then shift s2: s0 out, s1 s2 in
  buttoned: Bagged & Picks; // its button: s0 in at the end
  xAll: Bagged & Picks; // x: all of s0…s2 in, so all out
  arrowed: Picks; // a plain →
  escaped: Picks; // shift ← twice, then esc
  opened: string; // shift →, then enter: the pathname
  back: Picks; // back from that asset
  ogg: string; // the ogg's id
  played: string; // audio.player's src once space was pressed, the ogg picked last; "" when paused
  gem: string; // the gem's id
  carried: Picks; // a range ending on the gem, then the image tab
}

// Packed is the pack scenario's report.
export interface Packed {
  ids: string[];
  windowed: boolean;
  shiftClicked: Picks; // t0, then shift t2
  x: Bagged & Picks;
  escaped: Picks;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Searched | Packed | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

// picksOf reads the grid and the side after a while for them to settle.
async function picksOf(page: Page): Promise<Picks> {
  await page.waitForTimeout(250);
  const read = await page.evaluate(() => {
    const byIndex = (sel: string) =>
      [...document.querySelectorAll(sel)]
        .sort((a, b) => Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index")))
        .map((e) => e.getAttribute("data-id") ?? "");
    const cap = (e: Element) => (e.querySelector(".keycap")?.textContent ?? "").trim();
    const verb = (e: Element) =>
      [...e.childNodes]
        .filter((n) => !(n instanceof Element && n.classList.contains("keycap")))
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
    const picked = document.querySelector("aside.side section.picked");
    const b = picked === null ? undefined : [...picked.querySelectorAll("button")].find((e) => cap(e) === "x");
    const row = [...document.querySelectorAll("section.keys .key")].find((k) => cap(k) === "x");
    return {
      selected: byIndex(".tile.selected[data-id]"),
      picked: (picked?.querySelector("h2")?.textContent ?? "").trim(),
      button: b === undefined ? "" : verb(b),
      legend: row === undefined ? "" : verb(row),
      chosen: document.querySelector("aside.side section.chosen")?.getAttribute("data-id") ?? "",
      url: location.pathname + location.search,
    };
  });
  return read;
}

// baggedOf waits for the bar's counter to read n, then reads the bag and
// the picks, whether it came or not.
async function baggedOf(page: Page, n: number): Promise<Bagged & Picks> {
  await page
    .waitForFunction((n) => (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === String(n), n, { timeout: 2_000 })
    .catch(() => undefined);
  const bag = await page.evaluate(() => {
    let held: string[] = [];
    try {
      held = JSON.parse(sessionStorage.getItem("burk.selection") ?? "[]") as string[];
    } catch {
      held = ["not json"];
    }
    return {
      counter: (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim(),
      selection: held,
      inBag: [...document.querySelectorAll(".tile.in-bag[data-id]")]
        .sort((a, b) => Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index")))
        .map((e) => e.getAttribute("data-id") ?? ""),
      slots: [...document.querySelectorAll("aside.side section.bag .bag-slot[data-id]")].map((e) => e.getAttribute("data-id") ?? ""),
    };
  });
  return { ...bag, ...(await picksOf(page)) };
}

// press presses key with the focus off any button, as a keyboard user
// after a click would.
async function press(page: Page, key: string): Promise<void> {
  await page.evaluate(() => {
    const a = document.activeElement;
    if (a instanceof HTMLButtonElement) a.blur();
  });
  await page.keyboard.press(key);
}

// slotIDs are the grid's data-ids in scope, by data-index.
async function slotIDs(page: Page, scope: string): Promise<string[]> {
  return page.locator(`${scope} .tile[data-id]`).evaluateAll((els) =>
    els
      .sort((a, b) => Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index")))
      .map((e) => e.getAttribute("data-id") ?? ""),
  );
}

// newWindow waits a while for a page to open in context, as a shift-click
// left to the browser opens a new window; it closes it, and says whether
// one opened.
async function newWindow(context: BrowserContext): Promise<boolean> {
  const opened = await context.waitForEvent("page", { timeout: 1_000 }).catch(() => null);
  await opened?.close();
  return opened !== null;
}

async function slotClick(page: Page, id: string, shift = false): Promise<void> {
  await page.locator(`.tile[data-id="${id}"]`).click(shift ? { modifiers: ["Shift"] } : {});
}

async function searchScenario(page: Page): Promise<Searched> {
  await page.goto(url + "/?q=pickup");
  await page.waitForFunction(() => document.querySelectorAll(".tile[data-id]").length === 10);
  const ids = await slotIDs(page, "main");
  const kinds = await page.locator("main .tile[data-id]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-id") ?? "", e.getAttribute("data-kind") ?? ""])));
  const context = page.context();

  await slotClick(page, ids[1]);
  const opening = newWindow(context);
  await slotClick(page, ids[3], true);
  const windowed = await opening;
  const shiftClicked = await picksOf(page);
  await shot(page, "shift-clicked");
  await press(page, "Shift+ArrowRight");
  const shiftArrowed = await picksOf(page);
  await press(page, "x");
  const x = await baggedOf(page, 4);

  await slotClick(page, ids[0]);
  await slotClick(page, ids[2], true);
  const mixed = await picksOf(page);
  await page.locator("aside.side section.picked button").filter({ has: page.locator(".keycap", { hasText: /^x$/ }) }).first().click({ timeout: 1_000 }).catch(() => undefined);
  const buttoned = await baggedOf(page, 5);
  await press(page, "x");
  const xAll = await baggedOf(page, 2);
  await shot(page, "taken-out");

  await press(page, "ArrowRight");
  const arrowed = await picksOf(page);
  await press(page, "Shift+ArrowLeft");
  await press(page, "Shift+ArrowLeft");
  await press(page, "Escape");
  const escaped = await picksOf(page);

  await press(page, "Shift+ArrowRight");
  await press(page, "Enter");
  await page.waitForFunction(() => location.pathname.startsWith("/a/"), undefined, { timeout: 2_000 }).catch(() => undefined);
  const opened = await page.evaluate(() => location.pathname);
  if (opened.startsWith("/a/")) {
    await page.waitForSelector("section.asset[data-id]");
    await page.goBack();
    await page.waitForSelector(".tile[data-id]");
  }
  const back = await picksOf(page);

  const ogg = ids.find((id) => kinds[id] === "audio") ?? "";
  const o = ids.indexOf(ogg);
  await slotClick(page, ids[o === 0 ? 1 : o - 1]);
  await slotClick(page, ogg, true);
  await press(page, " ");
  await page.waitForFunction(() => (document.querySelector("audio.player") as HTMLAudioElement | null)?.paused === false, undefined, { timeout: 2_000 }).catch(() => undefined);
  const played = await page.evaluate(() => {
    const a = document.querySelector("audio.player") as HTMLAudioElement | null;
    return a === null || a.paused ? "" : (a.getAttribute("src") ?? "");
  });
  await press(page, " ");

  const gem = ids.find((id) => kinds[id] === "image") ?? "";
  const g = ids.indexOf(gem);
  await slotClick(page, ids[g === ids.length - 1 ? g - 1 : g + 1]);
  await slotClick(page, gem, true);
  await page.locator('button.tab[data-kind="image"]').click();
  await page.waitForFunction(() => location.search.includes("kind=image"));
  await page.waitForFunction(() => [...document.querySelectorAll(".tile[data-id]")].every((e) => e.getAttribute("data-kind") === "image"));
  const carried = await picksOf(page);
  return { ids, windowed, shiftClicked, shiftArrowed, x, mixed, buttoned, xAll, arrowed, escaped, opened, back, ogg, played, gem, carried };
}

async function packScenario(page: Page): Promise<Packed> {
  await openPack(page, url, townKey);
  const ids = await slotIDs(page, "section.pack");
  const context = page.context();
  await slotClick(page, ids[0]);
  const opening = newWindow(context);
  await slotClick(page, ids[2], true);
  const windowed = await opening;
  const shiftClicked = await picksOf(page);
  await shot(page, "pack-shift-clicked");
  await press(page, "x");
  const x = await baggedOf(page, 3);
  await press(page, "Escape");
  const escaped = await picksOf(page);
  return { ids, windowed, shiftClicked, x, escaped };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  search: searchScenario,
  pack: packScenario,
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
