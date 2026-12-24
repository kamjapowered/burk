// export_drive.ts: steers the export tray (/export) in the chromium headless
// shell through playwright-core, locked by bun.lock (decisions/0028),
// through one scenario, and prints one json report on stdout. export.test.ts
// runs it with bun run, as search.test.ts runs drive.ts.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/export_drive.ts <url> <scenario> <games>
//
// <games> is the config's games folder, read (never written) to see what a
// dry run left there. the page, as the scenarios read it:
//
//	header [data-counter="bag"] .counter-n
//	                                 how many assets the bag holds
//	header a[href="/export"]         opens the tray: the bag's counter
//	.tile[data-id]                   a grid's tile: a click selects it, x adds
//	                                 the selected tile's asset to the selection
//	section.asset button.put-in-bag  the asset page's "put in bag"; x on
//	                                 the asset page adds it too
//	section.tray                     the tray, at /export
//	  select.game-picker             the games of /api/games, an option each
//	                                 (value: its name); one valued "" while
//	                                 none is chosen
//	  .tray-item[data-id=<id>]       each selected asset, in the order added:
//	    img[src="/thumb/<id>"]       an image's thumbnail
//	    .target                      the file it goes to inside the game's
//	                                 assets, as the plan says
//	    .outcome                     the plan's mark: new, already there or
//	                                 conflict
//	    .owner                       a conflict's owner (tray.ts ownerText)
//	    input.folder                 its folder (--to), sent on Enter or change;
//	                                 empty is its kind's
//	    button.remove                takes it out of the selection
//	  .tray-message                  the server's refusal, or after an
//	                                 export, that it exported
//	  button.export-run              runs the export; disabled while the plan
//	                                 refuses or has a conflict
//
// scenarios, on gen's root:
//
//	tray      Sprites/door_open.png added with x on the search's grid,
//	          Audio/footstep_grass.wav with the asset page's button,
//	          sounds/rain.wav with x on its asset page, town pack's
//	          Tiles/cobble.png with x on the pack page's grid; a reload; the
//	          tray opened, the game demo chosen, the plan read and the games
//	          folder listed; rain removed; footstep's folder set to burk.json,
//	          then ../up, then sfx; a reload; the export run
//	conflict  kenney's Sprites/roof.png and town pack's Tiles/roof.png into
//	          the game other, then the second one's folder set to town
import { chromium, type Page } from "playwright-core";
import { thumbMiss } from "./asset_page";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Item is one .tray-item as the page shows it.
export interface Item {
  id: string;
  thumb: string; // its img's src, "" when it has none
  target: string;
  outcome: string;
  owner: string; // .owner's text, "" when it has none
  folder: string; // input.folder's value
}

// Tray is the tray as the page shows it.
export interface Tray {
  path: string; // location.pathname
  count: string; // the bar's bag counter
  game: string; // select.game-picker's value
  games: string[]; // its options' values, "" left out
  items: Item[];
  message: string; // .tray-message
  canExport: boolean; // button.export-run is enabled
}

// Trayed is the tray scenario's report.
export interface Trayed {
  ids: { door: string; footstep: string; rain: string; cobble: string };
  counts: string[]; // the bar's bag counter after each add
  reloaded: string; // the bar's bag counter after a reload of the pack page
  stored: string; // sessionStorage's burk.selection then
  opened: Tray; // the tray once opened, no game chosen
  planned: Tray; // once demo is chosen and its plan shown
  gamesAfterPlan: string[]; // every file and folder under the games folder then
  removed: Tray; // once rain is removed
  reserved: Tray; // footstep's folder set to burk.json
  climbing: Tray; // then to ../up
  folder: Tray; // then to sfx
  reloadedTray: Tray; // the tray reloaded
  exported: Tray; // once the export ran
}

// Conflicted is the conflict scenario's report.
export interface Conflicted {
  ids: { kenneyRoof: string; townRoof: string };
  conflict: Tray; // both roofs planned into other
  resolved: Tray; // the town's roof in its folder town
  gamesAfter: string[]; // every file and folder under the games folder then
}

export interface Report {
  errors: string[];
  failure: string;
  result: Trayed | Conflicted | null;
}

const [url, scenario, games] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

// idOf is the id of the asset at path in pack that a search for words
// finds, asked of the server directly.
async function idOf(words: string, pack: string, path: string): Promise<string> {
  const res = await fetch(`${url}/api/search?q=${encodeURIComponent(words)}&limit=200`);
  const body = (await res.json()) as { hits: { id: string; pack: string; path: string }[] };
  const hit = body.hits.find((h) => h.pack === pack && h.path === path);
  if (hit === undefined) throw new Error(`no asset ${pack}!/${path} among the hits of ${words}`);
  return hit.id;
}

// listed is every file and folder under dir, relative, sorted: folders end in /.
function listed(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((rel) => rel + (statSync(join(dir, rel)).isDirectory() ? "/" : ""))
    .sort();
}

async function count(page: Page): Promise<string> {
  return ((await page.locator('header [data-counter="bag"] .counter-n').textContent()) ?? "").trim();
}

// counted waits until the bar's bag counts n, and returns its text.
async function counted(page: Page, n: number): Promise<string> {
  await page.waitForFunction(
    (n) => (document.querySelector('header [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === String(n),
    n,
  );
  return count(page);
}

// tray reads the tray as it is.
async function tray(page: Page): Promise<Tray> {
  return page.evaluate(() => {
    const text = (el: Element | null) => (el?.textContent ?? "").trim();
    const picker = document.querySelector("section.tray select.game-picker");
    const run = document.querySelector("section.tray button.export-run");
    return {
      path: location.pathname,
      count: text(document.querySelector('header [data-counter="bag"] .counter-n')),
      game: picker instanceof HTMLSelectElement ? picker.value : "",
      games: picker instanceof HTMLSelectElement ? [...picker.options].map((o) => o.value).filter((v) => v !== "") : [],
      items: [...document.querySelectorAll("section.tray .tray-item[data-id]")].map((el) => {
        const folder = el.querySelector("input.folder");
        return {
          id: el.getAttribute("data-id") ?? "",
          thumb: el.querySelector("img")?.getAttribute("src") ?? "",
          target: text(el.querySelector(".target")),
          outcome: text(el.querySelector(".outcome")),
          owner: text(el.querySelector(".owner")),
          folder: folder instanceof HTMLInputElement ? folder.value : "",
        };
      }),
      message: text(document.querySelector("section.tray .tray-message")),
      canExport: run instanceof HTMLButtonElement && !run.disabled,
    };
  });
}

// planned waits until each item of targets shows its target, by id, and
// the tray holds no other.
async function planned(page: Page, targets: Record<string, string>): Promise<Tray> {
  await page.waitForFunction((targets) => {
    const items = [...document.querySelectorAll("section.tray .tray-item[data-id]")];
    return (
      items.length === Object.keys(targets).length &&
      items.every((el) => (el.querySelector(".target")?.textContent ?? "").trim() === targets[el.getAttribute("data-id") ?? ""])
    );
  }, targets);
  return tray(page);
}

// refused waits until .tray-message names word, and returns the tray.
async function refused(page: Page, word: string): Promise<Tray> {
  await page.waitForFunction(
    (word) => (document.querySelector("section.tray .tray-message")?.textContent ?? "").includes(word),
    word,
  );
  return tray(page);
}

// setFolder types folder into id's input.folder and sends it with Enter.
async function setFolder(page: Page, id: string, folder: string): Promise<void> {
  const input = page.locator(`section.tray .tray-item[data-id="${id}"] input.folder`);
  await input.fill(folder);
  await input.press("Enter");
}

// chooseGame picks game in the tray's picker.
async function chooseGame(page: Page, game: string): Promise<void> {
  await page.locator("section.tray select.game-picker").selectOption(game);
}

// openTray follows the header's link to the tray and waits for its n items.
async function openTray(page: Page, n: number): Promise<void> {
  await page.locator('header a[href="/export"]').click();
  await page.waitForFunction((n) => document.querySelectorAll("section.tray .tray-item[data-id]").length === n, n);
}

// pickTile clicks the tile named name in the grid, selecting it, and adds it with x.
async function pickTile(page: Page, name: string): Promise<void> {
  const tile = page.locator(".tile[data-id]").filter({ has: page.locator(".name", { hasText: name }) }).first();
  await tile.waitFor();
  await tile.click();
  await page.keyboard.press("x");
}

async function trayScenario(page: Page): Promise<Trayed> {
  const ids = {
    door: await idOf("door_open", "assets/kenney.zip", "Sprites/door_open.png"),
    footstep: await idOf("footstep_grass", "assets/kenney.zip", "Audio/footstep_grass.wav"),
    rain: await idOf("rain", "assets/sounds", "rain.wav"),
    cobble: await idOf("cobble", "assets/town pack.zip", "Tiles/cobble.png"),
  };
  const counts: string[] = [];
  await page.goto(`${url}/?q=door_open`);
  await pickTile(page, "door_open.png");
  counts.push(await counted(page, 1));
  await page.goto(`${url}/a/${ids.footstep}`);
  await page.locator("section.asset button.put-in-bag").click();
  counts.push(await counted(page, 2));
  await page.goto(`${url}/a/${ids.rain}`);
  await page.waitForSelector(`section.asset[data-id="${ids.rain}"] dl.facts dd`);
  await page.keyboard.press("x");
  counts.push(await counted(page, 3));
  await page.goto(`${url}/p/${encodeURIComponent("assets/town pack.zip")}`);
  await pickTile(page, "cobble.png");
  counts.push(await counted(page, 4));
  await page.reload();
  await page.waitForSelector(".tile[data-id]");
  const reloaded = await count(page);
  const stored = await page.evaluate(() => sessionStorage.getItem("burk.selection") ?? "");

  await openTray(page, 4);
  const opened = await tray(page);
  await chooseGame(page, "demo");
  const plan = await planned(page, {
    [ids.door]: "images/door_open.png",
    [ids.footstep]: "audio/footstep_grass.wav",
    [ids.rain]: "audio/rain.wav",
    [ids.cobble]: "images/cobble.png",
  });
  await shot(page, "tray-planned");
  const gamesAfterPlan = listed(games);

  await page.locator(`section.tray .tray-item[data-id="${ids.rain}"] button.remove`).click();
  await page.waitForFunction(() => document.querySelectorAll("section.tray .tray-item[data-id]").length === 3);
  await counted(page, 3);
  const removed = await tray(page);

  await setFolder(page, ids.footstep, "burk.json");
  const reserved = await refused(page, "burk.json");
  await shot(page, "tray-reserved");
  await setFolder(page, ids.footstep, "../up");
  const climbing = await refused(page, "../up");
  await setFolder(page, ids.footstep, "sfx");
  const folder = await planned(page, {
    [ids.door]: "images/door_open.png",
    [ids.footstep]: "sfx/footstep_grass.wav",
    [ids.cobble]: "images/cobble.png",
  });

  await page.reload();
  const reloadedTray = await planned(page, {
    [ids.door]: "images/door_open.png",
    [ids.footstep]: "sfx/footstep_grass.wav",
    [ids.cobble]: "images/cobble.png",
  });

  await page.locator("section.tray button.export-run").click();
  await refused(page, "exported");
  await page.waitForFunction(() => {
    const outcomes = [...document.querySelectorAll("section.tray .tray-item .outcome")];
    return outcomes.length === 3 && outcomes.every((el) => (el.textContent ?? "").trim() === "already there");
  });
  const exported = await tray(page);
  await shot(page, "tray-exported");
  return {
    ids, counts, reloaded, stored, opened, planned: plan, gamesAfterPlan, removed, reserved, climbing, folder,
    reloadedTray, exported,
  };
}

async function conflictScenario(page: Page): Promise<Conflicted> {
  const ids = {
    kenneyRoof: await idOf("roof", "assets/kenney.zip", "Sprites/roof.png"),
    townRoof: await idOf("roof", "assets/town pack.zip", "Tiles/roof.png"),
  };
  await page.goto(`${url}/a/${ids.kenneyRoof}`);
  await page.locator("section.asset button.put-in-bag").click();
  await counted(page, 1);
  await page.goto(`${url}/a/${ids.townRoof}`);
  await page.locator("section.asset button.put-in-bag").click();
  await counted(page, 2);
  await openTray(page, 2);
  await chooseGame(page, "other");
  const conflict = await planned(page, { [ids.kenneyRoof]: "images/roof.png", [ids.townRoof]: "images/roof.png" });
  await shot(page, "tray-conflict");
  await setFolder(page, ids.townRoof, "town");
  const resolved = await planned(page, { [ids.kenneyRoof]: "images/roof.png", [ids.townRoof]: "town/roof.png" });
  return { ids, conflict, resolved, gamesAfter: listed(games) };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  tray: trayScenario,
  conflict: conflictScenario,
};

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5_000);
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    // a refused folder's 400 is the browser's own console line, not the page's error.
    if (m.type() === "error" && !thumbMiss(m) && !m.text().includes("400")) report.errors.push(`console: ${m.text()}`);
  });
  const run = scenarios[scenario];
  if (run === undefined) throw new Error(`no scenario ${scenario}: want one of ${Object.keys(scenarios).join(", ")}`);
  if (games === undefined) throw new Error("no games folder given");
  report.result = await run(page);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
