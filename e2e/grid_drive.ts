// grid_drive.ts: steers the grid in the chromium headless shell through
// playwright-core, locked by bun.lock (decisions/0028), through one
// scenario, and prints one json report on stdout. grid.test.ts runs it with
// bun run, as search.test.ts runs drive.ts.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/grid_drive.ts <url> <scenario>
//
// scenarios, on gen's root (grid.zip: 10,000 "cell" assets):
//
//	scroll  /?q=cell, then the grid (.grid, the scroller) scrolled to its
//	        bottom again and again until the last tile is in the dom
//	chips   a search for cell, then the audio tab, the all tab, and a load
//	        of /?q=cell&kind=font
//	pack    a search for wav, then the pack filter set to assets/sounds
//	keys    /?q=cell: a click on the first tile, the arrows, /, enter, escape
//	thumbs  /?q=stone, /?q=door and /?q=cell, each until every tile's image
//	        has loaded, watching what the page fetches
import { chromium, type Page } from "playwright-core";
import { thumbMiss } from "./asset_page";
import { join } from "node:path";

// Scrolled is the scroll scenario's report.
export interface Scrolled {
  count: string; // the .count's text
  reachedEnd: boolean; // the tile at data-index total-1 was in the dom
  maxTiles: number; // the most .tile elements in the dom at any sample
  samples: number;
  clashes: string[]; // ids seen at two indices, or indices seen with two ids
}

// Chipped is the chips scenario's report.
export interface Chipped {
  all: string; // the count of q=cell
  audio: string; // the count once the audio tab is clicked
  audioURL: string; // location.search then
  audioPressed: string[]; // the data-kind of every tab aria-selected="true" then
  audioNames: string[]; // the .name of every tile then
  again: string; // the count once the all tab is clicked
  againURL: string;
  loaded: string; // the count of a load of /?q=cell&kind=font
  loadedPressed: string[];
  loadedWords: string; // the search bar's value then
}

// Face is an image tile's <img> once it has loaded.
export interface Face {
  name: string; // the tile's .name
  src: string; // the img's src attribute
  loaded: boolean; // complete, with a natural size
  width: number; // its natural size: the thumbnail's
  height: number;
}

// Thumbed is the thumbs scenario's report.
export interface Thumbed {
  stone: Face[];
  door: Face[];
  cell: Face[];
  raw: string[]; // every /raw/ url the page fetched, the audio tiles' left out
  failed: string[]; // every /thumb/ url answered other than 200
}

export interface Report {
  errors: string[];
  failure: string;
  result: Scrolled | Chipped | Thumbed | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

// countIs waits until the .count's text holds n as a whole number, its
// thousands grouped with a comma as the screen writes it (10,000).
async function countIs(page: Page, n: number): Promise<string> {
  await page.waitForFunction(
    (want) => new RegExp(`(^|[^\\d,])${want}([^\\d,]|$)`).test(document.querySelector(".count")?.textContent ?? ""),
    n.toLocaleString("en-US"),
    { timeout: 5_000 },
  );
  return (await page.locator(".count").textContent()) ?? "";
}

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function selectedIndex(page: Page): Promise<string> {
  return (await page.locator(".tile.selected").getAttribute("data-index")) ?? "";
}

async function selectedBox(page: Page): Promise<{ x: number; y: number }> {
  const b = await page.locator(".tile.selected").boundingBox();
  return { x: b?.x ?? -1, y: b?.y ?? -1 };
}

async function pressedChips(page: Page): Promise<string[]> {
  return page.locator('button.tab[aria-selected="true"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-kind") ?? ""));
}

async function names(page: Page): Promise<string[]> {
  return page.locator(".tile .name").allTextContents();
}

async function searchFor(page: Page, words: string, total: number): Promise<string> {
  const bar = page.locator('input[type="search"]');
  await bar.fill(words);
  await bar.press("Enter");
  return countIs(page, total);
}

async function scroll(page: Page): Promise<Scrolled> {
  await page.goto(url + "/?q=cell");
  const count = await countIs(page, 10_000);
  await page.waitForSelector(".tile[data-index]", { timeout: 5_000 });
  const out: Scrolled = { count, reachedEnd: false, maxTiles: 0, samples: 0, clashes: [] };
  const idAt = new Map<string, string>();
  const indexOf = new Map<string, string>();
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    await page.evaluate(() => {
      const g = document.querySelector(".grid");
      if (g !== null) g.scrollTop = g.scrollHeight;
    });
    await page.waitForTimeout(30);
    const seen = await page.evaluate(() =>
      [...document.querySelectorAll(".tile")].map((e) => [e.getAttribute("data-index") ?? "", e.getAttribute("data-id") ?? ""]),
    );
    out.samples++;
    out.maxTiles = Math.max(out.maxTiles, seen.length);
    for (const [index, id] of seen) {
      if ((idAt.get(index) ?? id) !== id || (indexOf.get(id) ?? index) !== index) out.clashes.push(`${index} ${id}`);
      idAt.set(index, id);
      indexOf.set(id, index);
    }
    if (idAt.has("9999")) {
      out.reachedEnd = true;
      break;
    }
  }
  await shot(page, "end");
  return out;
}

async function chips(page: Page): Promise<Chipped> {
  await page.goto(url + "/");
  const all = await searchFor(page, "cell", 10_000);
  await page.locator('button.tab[data-kind="audio"]').click();
  const audio = await countIs(page, 1_500);
  await page.waitForFunction(() => [...document.querySelectorAll(".tile .name")].every((e) => (e.textContent ?? "").endsWith(".wav")));
  await shot(page, "audio");
  const audioURL = await page.evaluate(() => location.search);
  const audioPressed = await pressedChips(page);
  const audioNames = await names(page);
  await page.locator('button.tab[data-kind="all"]').click();
  const again = await countIs(page, 10_000);
  const againURL = await page.evaluate(() => location.search);
  await page.goto(url + "/?q=cell&kind=font");
  const loaded = await countIs(page, 500);
  await shot(page, "font");
  return {
    all,
    audio,
    audioURL,
    audioPressed,
    audioNames,
    again,
    againURL,
    loaded,
    loadedPressed: await pressedChips(page),
    loadedWords: await page.locator('input[type="search"]').inputValue(),
  };
}

// faces loads /?q=words and returns each image tile's face once every one
// has loaded or failed.
async function faces(page: Page, words: string, sounds: Set<string>): Promise<Face[]> {
  await page.goto(url + "/?q=" + encodeURIComponent(words));
  await page.waitForSelector(".tile[data-index]", { timeout: 5_000 });
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".tile img")].every((i) => i.complete));
  await shot(page, `thumbs-${words}`);
  for (const id of await page.locator('.tile[data-kind="audio"]').evaluateAll((tiles) => tiles.map((t) => t.getAttribute("data-id") ?? ""))) sounds.add(id);
  return page.locator(".tile").evaluateAll((tiles) =>
    tiles.flatMap((tile) => {
      const img = tile.querySelector("img");
      if (img === null) return [];
      return [
        {
          name: tile.querySelector(".name")?.textContent ?? "",
          src: img.getAttribute("src") ?? "",
          loaded: img.complete && img.naturalWidth > 0,
          width: img.naturalWidth,
          height: img.naturalHeight,
        },
      ];
    }),
  );
}

async function thumbs(page: Page): Promise<Thumbed> {
  const raw: string[] = [];
  const failed: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/raw/")) raw.push(r.url());
  });
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith("/thumb/") && r.status() !== 200) failed.push(`${r.status()} ${r.url()}`);
  });
  const sounds = new Set<string>();
  const stone = await faces(page, "stone", sounds);
  const door = await faces(page, "door", sounds);
  const cell = await faces(page, "cell", sounds);
  // a sound tile reads /raw for its waveform; nothing else does.
  const others = raw.filter((u) => !sounds.has(new URL(u).pathname.slice("/raw/".length)));
  return { stone, door, cell, raw: others, failed };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { scroll, chips, thumbs };

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // a step that cannot happen fails in seconds, well inside the test's timeout.
  page.setDefaultTimeout(5_000);
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !thumbMiss(m)) report.errors.push(`console: ${m.text()}`);
  });
  const run = scenarios[scenario];
  if (run === undefined) throw new Error(`no scenario ${scenario}: want one of ${Object.keys(scenarios).join(", ")}`);
  report.result = await run(page);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
