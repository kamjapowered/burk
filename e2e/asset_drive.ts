// asset_drive.ts: steers the asset page (/a/<id>) in the chromium headless
// shell through playwright-core, pinned in the import (decisions/0009),
// through one scenario, and prints one json report on stdout. asset.test.ts
// runs it with bun run, as search.test.ts runs drive.ts.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/asset_drive.ts <url> <scenario>
//
// the page, as the scenarios read it:
//
//	section.asset[data-id=<id>]   the screen of the asset <id>
//	  .viewer                     its viewer: an <img> of /raw/<id>, an
//	                              <audio> of /raw/<id>, or a font's
//	                              .font-sample lines and its input.sample-input
//	  dl.facts                    its pack's facts: a dt (its name) and a dd
//	                              (its value) each
//	  button.put-in-bag           puts the asset in the bag
//	  .tags                       its tags: a .tag[data-tag=<word>] each, a
//	                              button inside it removes the word, and an
//	                              input.tag-input sends what is typed on Enter
//	  .message                    what went wrong, the server's error
//	header [data-counter="bag"] .counter-n  how many assets the bag holds
//
// scenarios, on gen's root:
//
//	image   kenney.zip's Sprites/door_open.png (16×16) and
//	        Textures/stone_big.png (512×384)
//	svg     Vector/door.svg
//	audio   Audio/theme_long.wav (10 min): played, then sought to 90 %
//	font    Fonts/blocky.ttf (family Blocky, every glyph two ems wide), then
//	        "burk sample" typed into its sample
//	export  "put in bag" on door_open.png, three times, then on door.svg, then
//	        a reload, then the grid
//	tags    on Sprites/doorway.png: "cozy UI" added, "two-words" refused,
//	        ui removed, then a reload
//	back    /?q=cell scrolled down, a tile opened, then escape; again, then
//	        the browser's back
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";

// Shown is an image's <img> on the asset page once it has loaded.
export interface Shown {
  src: string; // the img's src attribute
  loaded: boolean; // complete, with a natural size
  naturalWidth: number;
  naturalHeight: number;
  width: number; // as drawn, in css pixels
  height: number;
  rendering: string; // its computed image-rendering
  checker: string; // the first non-none background-image from the img up to section.asset, "" when none
  fits: boolean; // drawn inside the window
}

// Inline counts the elements that would run or inline a pack's file.
export interface Inline {
  object: number;
  iframe: number;
  embed: number;
  svg: number; // an inline <svg> anywhere in the document
}

// Imaged is the image scenario's report.
export interface Imaged {
  door: Shown;
  doorFacts: [string, string][];
  stone: Shown;
  inline: Inline;
}

// Svged is the svg scenario's report.
export interface Svged {
  svg: Shown;
  rawType: string; // the Content-Type /raw answered the svg with
  facts: [string, string][];
  inline: Inline;
}

// Ranged is one /raw/<id> answer the page fetched.
export interface Ranged {
  range: string; // the request's Range header, "" without one
  status: number;
}

// Played is the audio scenario's report.
export interface Played {
  src: string; // the audio's src, as a path
  controls: boolean; // the <audio>'s own controls: the viewer draws its own
  duration: number;
  playedTo: number; // currentTime after playing a while
  playing: boolean; // not paused then
  seekedTo: number; // currentTime after the seek
  target: number; // where the seek asked to go
  before: Ranged[]; // /raw answers before the seek
  after: Ranged[]; // and after it
  facts: [string, string][];
}

// Sample is a .font-sample line.
export interface Sample {
  text: string;
  size: string; // its computed font-size
  family: string; // its computed font-family
  ratio: number; // its text's width in its font over (length × size): 2 in Blocky, about 0.5 in a fallback
}

// Fonted is the font scenario's report.
export interface Fonted {
  loaded: string[]; // the family of every FontFace whose status is loaded
  fetched: Ranged[]; // /raw/<id> answers the page fetched
  samples: Sample[];
  edited: Sample[]; // the samples after typing into input.sample-input
  facts: [string, string][];
}

// Exported is the export scenario's report.
export interface Exported {
  door: string; // door_open.png's id
  svg: string; // door.svg's id
  afterOne: string; // the bar's bag counter after one add
  storedOne: string; // sessionStorage["burk.selection"] then
  afterTwice: string; // after pressing it again, which takes it out
  afterOther: string; // after adding door.svg
  storedTwo: string;
  afterReload: string; // on door.svg's page, reloaded
  onGrid: string; // on /?q=door
}

// Edit is a PUT /api/tags the page sent, and its answer.
export interface Edit {
  method: string;
  contentType: string;
  body: unknown;
  status: number;
}

// Tagged is the tags scenario's report.
export interface Tagged {
  id: string; // doorway.png's id
  first: string[]; // the .tag[data-tag] words when the page loads
  added: string[]; // after "cozy UI" and Enter
  addEdit: Edit | null;
  refused: string[]; // after "two-words" and Enter
  refusedEdit: Edit | null;
  message: string; // section.asset .message's text then
  removed: string[]; // after ui's remove button
  removeEdit: Edit | null;
  reloaded: string[]; // after a reload
}

// Backed is one way back from an asset to the grid.
export interface Backed {
  scrollBefore: number; // the grid's scrollTop when the tile was opened
  opened: string; // the opened tile's data-id
  openedPath: string; // location.pathname on the asset page
  path: string; // location.pathname back on the grid
  search: string; // location.search then
  scrollAfter: number; // the grid's scrollTop then
  selected: string; // the data-id of the .tile.selected then
  inDom: boolean; // the opened tile is in the dom then
}

// Back is the back scenario's report.
export interface Back {
  escape: Backed;
  browser: Backed;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Imaged | Svged | Played | Fonted | Exported | Tagged | Back | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

// idOf is the id of the asset at path that a search for words finds, asked
// of the server directly.
async function idOf(words: string, path: string): Promise<string> {
  const res = await fetch(`${url}/api/search?q=${encodeURIComponent(words)}&limit=200`);
  const body = (await res.json()) as { hits: { id: string; path: string }[] };
  const hit = body.hits.find((h) => h.path === path);
  if (hit === undefined) throw new Error(`no asset ${path} among the hits of ${words}`);
  return hit.id;
}

// open loads the asset page of id and waits for its facts.
async function open(page: Page, id: string): Promise<void> {
  await page.goto(`${url}/a/${id}`);
  await page.waitForSelector(`section.asset[data-id="${id}"] dl.facts dd`);
}

async function facts(page: Page): Promise<[string, string][]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("section.asset dl.facts dt")].map((dt): [string, string] => [
      (dt.textContent ?? "").trim(),
      (dt.nextElementSibling?.textContent ?? "").trim(),
    ]),
  );
}

async function inline(page: Page): Promise<Inline> {
  return page.evaluate(() => ({
    object: document.querySelectorAll("object").length,
    iframe: document.querySelectorAll("iframe").length,
    embed: document.querySelectorAll("embed").length,
    svg: document.querySelectorAll("svg").length,
  }));
}

// shown waits for the viewer's <img> to load and measures it.
async function shown(page: Page): Promise<Shown> {
  await page.waitForFunction(() => {
    const img = document.querySelector("section.asset .viewer img");
    return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
  });
  // a layout pass after the load: the page may size the image once it knows it.
  await page.waitForTimeout(100);
  return page.evaluate(() => {
    const img = document.querySelector("section.asset .viewer img") as HTMLImageElement;
    const box = img.getBoundingClientRect();
    let checker = "";
    for (let at: Element | null = img; at !== null && checker === ""; at = at.parentElement) {
      const bg = getComputedStyle(at).backgroundImage;
      if (bg !== "none" && bg !== "") checker = bg;
      if (at.matches("section.asset")) break;
    }
    return {
      src: img.getAttribute("src") ?? "",
      loaded: img.complete && img.naturalWidth > 0,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      width: box.width,
      height: box.height,
      rendering: getComputedStyle(img).imageRendering,
      checker,
      fits: box.left >= 0 && box.top >= 0 && box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5,
    };
  });
}

async function image(page: Page): Promise<Imaged> {
  await open(page, await idOf("door_open", "Sprites/door_open.png"));
  const door = await shown(page);
  const doorFacts = await facts(page);
  await shot(page, "door");
  await open(page, await idOf("stone_big", "Textures/stone_big.png"));
  const stone = await shown(page);
  await shot(page, "stone");
  return { door, doorFacts, stone, inline: await inline(page) };
}

async function svg(page: Page): Promise<Svged> {
  const id = await idOf("door", "Vector/door.svg");
  let rawType = "";
  page.on("response", (r) => {
    if (new URL(r.url()).pathname === `/raw/${id}`) rawType = r.headers()["content-type"] ?? "";
  });
  await open(page, id);
  const s = await shown(page);
  await shot(page, "svg");
  return { svg: s, rawType, facts: await facts(page), inline: await inline(page) };
}

// rawAnswers records every /raw/<id> answer into the list it returns.
function rawAnswers(page: Page, id: string): Ranged[] {
  const seen: Ranged[] = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname === `/raw/${id}`) seen.push({ range: r.request().headers()["range"] ?? "", status: r.status() });
  });
  return seen;
}

async function audio(page: Page): Promise<Played> {
  const id = await idOf("theme_long", "Audio/theme_long.wav");
  const seen = rawAnswers(page, id);
  await open(page, id);
  await page.waitForSelector("section.asset .viewer audio", { state: "attached" });
  const head = await page.evaluate(async () => {
    const a = document.querySelector("section.asset .viewer audio") as HTMLAudioElement;
    if (a.readyState < 1) await new Promise((ok) => a.addEventListener("loadedmetadata", ok, { once: true }));
    await a.play();
    const start = performance.now();
    while (a.currentTime < 0.3 && performance.now() - start < 4000) await new Promise((ok) => setTimeout(ok, 50));
    return {
      src: new URL(a.currentSrc || a.src, location.href).pathname,
      controls: a.controls,
      duration: a.duration,
      playedTo: a.currentTime,
      playing: !a.paused,
    };
  });
  await shot(page, "playing");
  const before = [...seen];
  const target = head.duration * 0.9;
  const seekedTo = await page.evaluate(async (to) => {
    const a = document.querySelector("section.asset .viewer audio") as HTMLAudioElement;
    const sought = new Promise((ok) => a.addEventListener("seeked", ok, { once: true }));
    a.currentTime = to;
    await sought;
    return a.currentTime;
  }, target);
  await page.waitForTimeout(300);
  return { ...head, seekedTo, target, before, after: seen.slice(before.length), facts: await facts(page) };
}

// samples reads every .font-sample line, measuring its text in its own font.
async function samples(page: Page): Promise<Sample[]> {
  return page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    return [...document.querySelectorAll("section.asset .font-sample")].map((el) => {
      const cs = getComputedStyle(el);
      const text = (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.textContent) ?? "";
      ctx.font = `${cs.fontSize} ${cs.fontFamily}`;
      const size = parseFloat(cs.fontSize);
      return { text, size: cs.fontSize, family: cs.fontFamily, ratio: text === "" ? 0 : ctx.measureText(text).width / (text.length * size) };
    });
  });
}

async function font(page: Page): Promise<Fonted> {
  const id = await idOf("blocky", "Fonts/blocky.ttf");
  const fetched = rawAnswers(page, id);
  await open(page, id);
  await page.waitForFunction(() => [...document.fonts].some((f) => f.status === "loaded"));
  await page.waitForSelector("section.asset .font-sample");
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family));
  const before = await samples(page);
  await shot(page, "font");
  await page.locator("section.asset input.sample-input").fill("burk sample");
  await page.waitForTimeout(100);
  const edited = await samples(page);
  await shot(page, "font-edited");
  return { loaded, fetched, samples: before, edited, facts: await facts(page) };
}

async function count(page: Page): Promise<string> {
  return ((await page.locator('header [data-counter="bag"] .counter-n').textContent()) ?? "").trim();
}

async function stored(page: Page): Promise<string> {
  return page.evaluate(() => sessionStorage.getItem("burk.selection") ?? "");
}

async function exported(page: Page): Promise<Exported> {
  const door = await idOf("door_open", "Sprites/door_open.png");
  const svg = await idOf("door", "Vector/door.svg");
  await open(page, door);
  const add = page.locator("section.asset button.put-in-bag");
  await add.click();
  await page.waitForFunction(() => /(^|\D)1(\D|$)/.test(document.querySelector('header [data-counter="bag"] .counter-n')?.textContent ?? ""));
  const afterOne = await count(page);
  const storedOne = await stored(page);
  await add.click();
  await page.waitForTimeout(100);
  const afterTwice = await count(page);
  // a second press takes it out; a third puts it back.
  await add.click();
  await page.waitForFunction(() => /(^|\D)1(\D|$)/.test(document.querySelector('header [data-counter="bag"] .counter-n')?.textContent ?? ""));
  await open(page, svg);
  await page.locator("section.asset button.put-in-bag").click();
  await page.waitForFunction(() => /(^|\D)2(\D|$)/.test(document.querySelector('header [data-counter="bag"] .counter-n')?.textContent ?? ""));
  const afterOther = await count(page);
  const storedTwo = await stored(page);
  await page.reload();
  await page.waitForSelector(`section.asset[data-id="${svg}"] dl.facts dd`);
  const afterReload = await count(page);
  await shot(page, "export");
  await page.goto(`${url}/?q=door`);
  await page.waitForSelector(".tile[data-id]");
  const onGrid = await count(page);
  return { door, svg, afterOne, storedOne, afterTwice, afterOther, storedTwo, afterReload, onGrid };
}

async function tagWords(page: Page): Promise<string[]> {
  return page.locator("section.asset .tags .tag[data-tag]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tag") ?? ""));
}

// typeTags types words into the tag field, presses Enter, and returns the
// PUT /api/tags it sent and its answer.
async function typeTags(page: Page, words: string): Promise<Edit> {
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/tags");
  const field = page.locator("section.asset input.tag-input");
  await field.fill(words);
  await field.press("Enter");
  return editOf(await answered);
}

async function editOf(r: Awaited<ReturnType<Page["waitForResponse"]>>): Promise<Edit> {
  const req = r.request();
  return { method: req.method(), contentType: req.headers()["content-type"] ?? "", body: req.postDataJSON(), status: r.status() };
}

async function tags(page: Page): Promise<Tagged> {
  const id = await idOf("doorway", "Sprites/doorway.png");
  await open(page, id);
  await page.waitForSelector("section.asset input.tag-input");
  const first = await tagWords(page);
  const out: Tagged = {
    id, first, added: [], addEdit: null, refused: [], refusedEdit: null, message: "", removed: [], removeEdit: null, reloaded: [],
  };
  out.addEdit = await typeTags(page, "cozy UI");
  await page.waitForSelector('section.asset .tag[data-tag="ui"]');
  out.added = await tagWords(page);
  await shot(page, "tags-added");
  out.refusedEdit = await typeTags(page, "two-words");
  await page.waitForFunction(() => (document.querySelector("section.asset .message")?.textContent ?? "").includes("two-words"));
  out.message = ((await page.locator("section.asset .message").textContent()) ?? "").trim();
  out.refused = await tagWords(page);
  await shot(page, "tags-refused");
  const removed = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/tags");
  await page.locator('section.asset .tag[data-tag="ui"] button').click();
  out.removeEdit = await editOf(await removed);
  await page.waitForSelector('section.asset .tag[data-tag="ui"]', { state: "detached" });
  out.removed = await tagWords(page);
  await page.reload();
  await page.waitForSelector(`section.asset[data-id="${id}"] .tags`);
  await page.waitForSelector('section.asset .tag[data-tag="cozy"]');
  out.reloaded = await tagWords(page);
  return out;
}

async function gridScroll(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelector(".grid")?.scrollTop ?? -1);
}

// openFromGrid scrolls the grid of /?q=cell down, clicks the tile at the
// middle of the view and opens it with enter.
async function openFromGrid(page: Page, to: number): Promise<{ scrollBefore: number; opened: string; openedPath: string }> {
  await page.evaluate((top) => {
    const g = document.querySelector(".grid");
    if (g !== null) g.scrollTop = top;
  }, to);
  await page.waitForTimeout(300);
  const box = await page.locator(".grid").boundingBox();
  if (box === null) throw new Error("no .grid on the page");
  const opened = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest(".tile[data-id]")?.getAttribute("data-id") ?? "",
    [box.x + box.width / 2, box.y + box.height / 2] as const,
  );
  if (opened === "") throw new Error(`no tile at the middle of the grid scrolled to ${to}`);
  await page.locator(`.tile[data-id="${opened}"]`).click();
  const scrollBefore = await gridScroll(page);
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${opened}"]`);
  return { scrollBefore, opened, openedPath: await page.evaluate(() => location.pathname) };
}

async function backOnGrid(page: Page, o: { scrollBefore: number; opened: string; openedPath: string }): Promise<Backed> {
  await page.waitForFunction(() => location.pathname === "/");
  await page.waitForSelector(".tile[data-id]");
  await page.waitForTimeout(300);
  return {
    ...o,
    path: await page.evaluate(() => location.pathname),
    search: await page.evaluate(() => location.search),
    scrollAfter: await gridScroll(page),
    selected: (await page.locator(".tile.selected").first().getAttribute("data-id").catch(() => "")) ?? "",
    inDom: (await page.locator(`.tile[data-id="${o.opened}"]`).count()) === 1,
  };
}

async function back(page: Page): Promise<Back> {
  await page.goto(`${url}/?q=cell`);
  await page.waitForSelector(".tile[data-id]");
  const first = await openFromGrid(page, 20_000);
  await shot(page, "back-asset");
  await page.keyboard.press("Escape");
  const escape = await backOnGrid(page, first);
  await shot(page, "back-escape");
  const second = await openFromGrid(page, 40_000);
  await page.goBack();
  const browser = await backOnGrid(page, second);
  await shot(page, "back-browser");
  return { escape, browser };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  image, svg, audio, font, export: exported, tags, back,
};

const browser = await chromium.launch({
  executablePath: process.env.BURK_CHROME,
  headless: true,
  // the audio scenario plays from a script, with no click on the controls.
  args: ["--autoplay-policy=no-user-gesture-required"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5_000);
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    // the refused tag's 400 is the browser's own console line, not the page's error.
    if (m.type() === "error" && !(scenario === "tags" && m.text().includes("400"))) report.errors.push(`console: ${m.text()}`);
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
