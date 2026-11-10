// export_screen_drive.ts: steers the export screen (/export) in the chromium
// headless shell through playwright-core, pinned in the import
// (decisions/0009), at the figma frames' size, through one scenario, and
// prints one json report on stdout. export_screen.test.ts runs it with bun
// run; export_page.ts says what it reads.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/export_screen_drive.ts <url> <scenario> <frames dir>
//
// scenarios, on gen's root, the bag figma's three: pickup.zip's
// pickup_heart.png, pickup_chest.png, pickup_gem_blue.png, each into the
// folder items. the test made a temp game per mode (light, dark) whose
// assets already hold the chest (burk export --to items) and a file burk
// did not export at items/pickup_gem_blue.png.
//
//	states  per mode: the empty bag (the mode's game chosen), choose a game
//	        (the bag filled, no game), the plan with a conflict (the game
//	        chosen), ready (the gem's folder set to gems), done (export
//	        run); a screenshot of each into <frames dir>; then empty the
//	        bag pressed
//	keys    the screen opened from a search by the bag's counter, then esc;
//	        loaded directly, then esc
import { chromium, type Browser, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { idOf, viewport, watch } from "./asset_page";
import { folderOf, lineIs, marksAre, screenOf, type Screen } from "./export_page";

// States are one mode's screens, in the order the drive reached them.
export interface States {
  game: string;
  ids: { heart: string; chest: string; gem: string };
  empty: Screen;
  choose: Screen;
  conflict: Screen;
  ready: Screen;
  done: Screen;
  emptied: Emptied | null; // after empty the bag; null when done showed none
}

// Emptied is the screen after empty the bag, and the bag as kept.
export interface Emptied {
  screen: Screen;
  bag: string; // the bar's bag counter
  selection: string | null; // sessionStorage burk.selection
  folders: string | null; // burk.folders
  game: string | null; // burk.game
}

// Shot is one frame's screenshot.
export interface Shot {
  frame: string; // "burk / light / export · ready"
  file: string;
  barBackground: string;
  bodyBackground: string;
}

export interface Stated {
  light: States;
  dark: States;
  shots: Shot[];
}

// Keyed is the keys scenario's report.
export interface Keyed {
  keys: Screen["keys"]; // the side's keys on the screen
  fromSearch: string; // pathname + search after esc, opened from /?q=pickup
  direct: string; // pathname + search after esc, /export loaded directly
}

export interface Report {
  errors: string[];
  failure: string;
  result: Stated | Keyed | null;
}

const [url, scenario, frames] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

// fileOf is a frame's screenshot's file name: "burk / light / export ·
// plan with a conflict" is burk-light-export-plan-with-a-conflict.png.
function fileOf(frame: string): string {
  return frame.replace(/ · | \/ /g, "-").replace(/ /g, "-") + ".png";
}

// shoot writes the screen as frame's screenshot, once its images and fonts
// are in, and returns what it shows.
async function shoot(page: Page, frame: string): Promise<Shot> {
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("section.tray img")].every((i) => i.complete));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(100);
  const file = join(frames, fileOf(frame));
  await page.screenshot({ path: file });
  const colours = await page.evaluate(() => ({
    bar: getComputedStyle(document.querySelector("header.bar") ?? document.body).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor,
  }));
  return { frame, file, barBackground: colours.bar, bodyBackground: colours.body };
}

// rowsShown waits until the screen holds n rows.
async function rowsShown(page: Page, n: number): Promise<void> {
  await page.waitForFunction((n) => document.querySelectorAll("section.tray .tray-item[data-id]").length === n, n);
}

async function modeStates(browser: Browser, mode: "light" | "dark", shots: Shot[]): Promise<States> {
  const ids = {
    heart: await idOf(url, "pickup_heart", "assets/pickup.zip", "Sprites/pickup_heart.png"),
    chest: await idOf(url, "pickup_chest", "assets/pickup.zip", "Sprites/pickup_chest.png"),
    gem: await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png"),
  };
  const game = mode;
  const context = await browser.newContext({ viewport, colorScheme: mode });
  const page = await context.newPage();
  page.setDefaultTimeout(5_000);
  watch(page, report.errors);
  const frame = (name: string) => `burk / ${mode} / export · ${name}`;

  await page.goto(url + "/");
  await page.evaluate((game) => {
    sessionStorage.setItem("burk.selection", "[]");
    sessionStorage.setItem("burk.game", game);
  }, game);
  await page.goto(url + "/export");
  await page.waitForSelector("section.tray .tray-empty");
  await page.waitForSelector("section.tray aside.side section.plan button.export-run");
  const empty = await screenOf(page);
  shots.push(await shoot(page, frame("empty bag")));

  await page.evaluate((ids) => {
    sessionStorage.setItem("burk.selection", JSON.stringify([ids.heart, ids.chest, ids.gem]));
    sessionStorage.setItem("burk.folders", JSON.stringify({ [ids.heart]: "items", [ids.chest]: "items", [ids.gem]: "items" }));
    sessionStorage.removeItem("burk.game");
  }, ids);
  await page.reload();
  await rowsShown(page, 3);
  await lineIs(page, "choose a game");
  const choose = await screenOf(page);
  shots.push(await shoot(page, frame("choose a game")));

  await page.locator("section.tray select.game-picker").selectOption(game);
  await marksAre(page, ["new", "already there", "conflict"]);
  const conflict = await screenOf(page);
  shots.push(await shoot(page, frame("plan with a conflict")));

  await folderOf(page, ids.gem, "gems");
  await marksAre(page, ["new", "already there", "new"]);
  const ready = await screenOf(page);
  shots.push(await shoot(page, frame("ready")));

  await page.locator("section.tray aside.side section.plan button.export-run").click();
  await lineIs(page, `exported 2 files into ${game}, listed in assets/burk.json.`);
  await marksAre(page, ["already there", "already there", "already there"]);
  const done = await screenOf(page);
  shots.push(await shoot(page, frame("done")));

  let emptied: Emptied | null = null;
  const emptyBag = page.locator("section.tray aside.side section.plan button.empty-bag");
  if ((await emptyBag.count()) > 0) {
    await emptyBag.click();
    await page.waitForSelector("section.tray .tray-empty");
    const kept = await page.evaluate(() => ({
      bag: (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim(),
      selection: sessionStorage.getItem("burk.selection"),
      folders: sessionStorage.getItem("burk.folders"),
      game: sessionStorage.getItem("burk.game"),
    }));
    emptied = { screen: await screenOf(page), ...kept };
  }

  await context.close();
  return { game, ids, empty, choose, conflict, ready, done, emptied };
}

async function statesScenario(browser: Browser): Promise<Stated> {
  if (frames === undefined || frames === "") throw new Error("no frames folder given");
  const shots: Shot[] = [];
  const light = await modeStates(browser, "light", shots);
  const dark = await modeStates(browser, "dark", shots);
  return { light, dark, shots };
}

async function keysScenario(browser: Browser): Promise<Keyed> {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  watch(page, report.errors);
  const where = () => page.evaluate(() => location.pathname + location.search);

  await page.goto(url + "/?q=pickup");
  await page.waitForSelector(".tile[data-id]");
  await page.locator('header a[href="/export"]').click();
  await page.waitForSelector("section.tray aside.side section.keys .key");
  const keys = (await screenOf(page)).keys;
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => location.pathname !== "/export");
  const fromSearch = await where();

  const direct = await browser.newPage({ viewport });
  direct.setDefaultTimeout(5_000);
  watch(direct, report.errors);
  await direct.goto(url + "/export");
  await direct.waitForSelector("section.tray aside.side section.keys .key");
  await direct.keyboard.press("Escape");
  await direct.waitForFunction(() => location.pathname !== "/export");
  const loaded = await direct.evaluate(() => location.pathname + location.search);
  return { keys, fromSearch, direct: loaded };
}

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  if (scenario === "states") report.result = await statesScenario(browser);
  else if (scenario === "keys") report.result = await keysScenario(browser);
  else throw new Error(`no scenario ${scenario}: want states or keys`);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
