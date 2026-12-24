// pack_drive.ts: steers the pack page (/p/<key>) in the chromium headless
// shell through playwright-core, locked by bun.lock (decisions/0028),
// through one scenario, and prints one json report on stdout. pack.test.ts
// runs it with bun run, as search.test.ts runs drive.ts.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/pack_drive.ts <url> <scenario>
//
// the page, as the scenarios read it (pack_page.ts has the whole page):
//
//	section.pack[data-key=<key>]  the screen of the pack <key>, at
//	                              /p/<encodeURIComponent(key)>
//	  .panel.frame .heading h2    the pack's name
//	  section.about dl.facts      its facts: a dt (its name) and a dd (its
//	                              value) each
//	  .licence                    its licence, one form:
//	    a.licence-file            the confirmed file, linked to /raw/<id>
//	    .licence-none             says it has no licence file, when confirmed so
//	    .licence-label            the confirmed label, when there is one
//	    .candidate[data-file=<f>] each candidate while not confirmed, best
//	                              first: a radio and an a[href] to /raw/<id>
//	    .no-licence               the radio "no licence file"
//	    input.licence-label-input the label sent with a confirmation; left out
//	                              when empty
//	    button.confirm-licence    confirms the radio checked
//	  .tags                       its own tags: a .tag[data-tag=<word>] each,
//	                              a button inside it removes the word, an
//	                              a.tag-search inside it opens the search
//	                              filtered by it; input.tag-input sends what
//	                              is typed on Enter
//	  .nested                     an a[href] to /p/<key> per pack nested in it
//	  .tile[data-id]              its assets and its nested zips', the
//	                              grid's: a click selects, Enter opens
//	.tag-mark[data-tag]           the search's tag mark, when the search
//	                              has a tag: a click clears it
//
// scenarios, on gen's root: "town pack.zip" (Licence.md, Docs/credits.txt,
// Tiles/cobble.png, Tiles/roof.png) and nested in it "Extras (15ü).zip"
// (Tiles/well.png, CREDITS.txt), its name in cp437 in the zip.
//
//	open     the town pack, then its nested pack through its link, back,
//	         and the nested pack's page reloaded
//	licence  the town pack's first candidate confirmed, then a reload; the
//	         nested pack confirmed as having none, labelled CC0, then a reload
//	tags     the town pack tagged "Medieval"; its roof opened from its grid;
//	         back; the asset's pack link; back; escape from the asset
//	chip     the town pack's tag opened as a search; "roof" searched in it;
//	         its chip cleared; /?q=roof&tag=medieval loaded
import { chromium, type Page } from "playwright-core";
import { thumbMiss } from "./asset_page";
import { join } from "node:path";

const townKey = "assets/town pack.zip";
const extrasKey = "assets/town pack.zip!/Extras (15ü).zip";

// Request is a request the page sent to the api, and its answer.
export interface Request {
  method: string;
  path: string; // the url's pathname, decoded
  segments: number; // how many / its escaped pathname holds
  contentType: string;
  body: unknown;
  status: number;
}

// Opened is the open scenario's report.
export interface Opened {
  path: string; // location.pathname on the town pack's page
  key: string; // section.pack's data-key
  heading: string; // the panel's .heading h2
  facts: [string, string][]; // section.about's
  api: { name: string; kind: string; size: number; assets: number; kinds: Record<string, number> }; // /api/packs/<key>
  tiles: string[]; // the .tile[data-id] ids, sorted
  packHits: string[]; // /api/search?pack=<key>'s hit ids, sorted
  candidates: string[]; // the .candidate data-files, in order
  candidateLinks: string[]; // the href of each candidate's link
  candidateIDs: string[]; // /api/packs/<key>'s ids of the candidates, in order
  nested: string[]; // the .nested a hrefs
  nestedKey: string; // section.pack's data-key once its nested link is clicked
  nestedPath: string; // location.pathname then
  nestedHeading: string;
  nestedTiles: string[];
  backKey: string; // section.pack's data-key after the browser's back
  reloadedKey: string; // the nested pack's page, reloaded
}

// Licensed is the licence scenario's report.
export interface Licensed {
  confirm: Request | null; // the PUT a candidate's button sent
  fileHref: string; // a.licence-file's href then
  fileText: string;
  fileID: string; // /api/packs/<key>'s ids["Licence.md"]
  candidatesAfter: number; // .candidate elements then
  reloadedHref: string; // a.licence-file's href after a reload
  none: Request | null; // the PUT no-licence sent, on the nested pack
  noneText: string; // .licence-none's text then
  labelText: string; // .licence-label's text then
  reloadedNone: boolean; // .licence-none is there after a reload
  reloadedLabel: string;
}

// Tagged is the tags scenario's report.
export interface Tagged {
  edit: Request | null; // the PUT the tag field sent
  packTags: string[]; // the pack page's .tag[data-tag] words then
  roof: string; // the town's roof.png id
  assetPath: string; // location.pathname once its tile is opened
  assetTags: string[]; // section.asset's .tag[data-tag] words
  assetTagButtons: number; // buttons inside its medieval tag: none, it is the pack's
  packLink: string; // section.asset a.open-pack's href
  backPath: string; // location.pathname after the browser's back
  backKey: string; // section.pack's data-key then
  backTags: string[];
  linkedKey: string; // section.pack's data-key after the asset's pack link
  linkBackPath: string; // location.pathname after back from it
  escapePath: string; // location.pathname after escape on the asset opened from the pack
}

// Chipped is the chip scenario's report.
export interface Chipped {
  tagURL: string; // location.pathname + search after the pack tag's a.tag-search
  chip: string[]; // .tag-mark data-tags then
  tiles: string[]; // the .tile[data-id] ids, sorted
  tagHits: string[]; // /api/search?tag=medieval's hit ids, sorted
  roofURL: string; // after "roof" and Enter in the bar
  roofTiles: string[];
  townRoof: string; // the town's roof.png id
  clearedURL: string; // after a click on the chip
  clearedChips: number; // .tag-mark elements then
  clearedTiles: string[];
  roofHits: string[]; // /api/search?q=roof's hit ids, sorted
  loadedChip: string[]; // .tag-mark data-tags on /?q=roof&tag=medieval loaded
  loadedTiles: string[];
}

export interface Report {
  errors: string[];
  failure: string;
  result: Opened | Licensed | Tagged | Chipped | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

// api asks the server directly, as json.
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url + path, init);
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

async function hitIDs(query: string): Promise<string[]> {
  const body = await api<{ hits: { id: string }[] }>(`/api/search?${query}&limit=200`);
  return body.hits.map((h) => h.id).sort();
}

async function idOf(words: string, pack: string, path: string): Promise<string> {
  const body = await api<{ hits: { id: string; pack: string; path: string }[] }>(`/api/search?q=${encodeURIComponent(words)}&limit=200`);
  const hit = body.hits.find((h) => h.pack === pack && h.path === path);
  if (hit === undefined) throw new Error(`no asset ${pack}!/${path} among the hits of ${words}`);
  return hit.id;
}

function packPage(key: string): string {
  return `/p/${encodeURIComponent(key)}`;
}

// openPack loads the page of the pack key and waits for its facts and tiles.
async function openPack(page: Page, key: string): Promise<void> {
  await page.goto(url + packPage(key));
  await shownPack(page, key);
}

async function shownPack(page: Page, key: string): Promise<void> {
  await page.waitForSelector(`section.pack[data-key="${key}"] dl.facts dd`);
  await page.waitForSelector(`section.pack[data-key="${key}"] .tile[data-id]`);
}

async function packKey(page: Page): Promise<string> {
  return (await page.locator("section.pack").first().getAttribute("data-key")) ?? "";
}

async function facts(page: Page, section: string): Promise<[string, string][]> {
  return page.evaluate(
    (s) =>
      [...document.querySelectorAll(`${s} dl.facts dt`)].map((dt): [string, string] => [
        (dt.textContent ?? "").trim(),
        (dt.nextElementSibling?.textContent ?? "").trim(),
      ]),
    section,
  );
}

async function heading(page: Page): Promise<string> {
  const h2 = page.locator("section.pack .panel.frame .heading h2").first();
  if ((await h2.count()) === 0) return "";
  return ((await h2.textContent()) ?? "").trim();
}

async function tiles(page: Page, within: string): Promise<string[]> {
  const ids = await page.locator(`${within} .tile[data-id]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? ""));
  return ids.sort();
}

async function words(page: Page, section: string): Promise<string[]> {
  return page.locator(`${section} .tags .tag[data-tag]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-tag") ?? ""));
}

async function path(page: Page): Promise<string> {
  return page.evaluate(() => location.pathname);
}

// sent waits for the next api request whose decoded path is want, and
// returns it with its answer.
async function sent(page: Page, want: string, act: () => Promise<void>): Promise<Request> {
  const answered = page.waitForResponse((r) => decodeURIComponent(new URL(r.url()).pathname) === want && r.request().method() !== "GET");
  await act();
  const r = await answered;
  const req = r.request();
  const raw = new URL(r.url()).pathname;
  return {
    method: req.method(),
    path: decodeURIComponent(raw),
    segments: raw.split("/").length - 1,
    contentType: req.headers()["content-type"] ?? "",
    body: req.postDataJSON(),
    status: r.status(),
  };
}

async function open(page: Page): Promise<Opened> {
  await openPack(page, townKey);
  const info = await api<Opened["api"] & { candidates?: string[]; ids: Record<string, string> }>(`/api/packs/${encodeURIComponent(townKey)}`);
  const out: Opened = {
    path: await path(page),
    key: await packKey(page),
    heading: await heading(page),
    facts: await facts(page, "section.pack section.about"),
    api: { name: info.name, kind: info.kind, size: info.size, assets: info.assets, kinds: info.kinds },
    tiles: await tiles(page, "section.pack"),
    packHits: await hitIDs(`pack=${encodeURIComponent(townKey)}`),
    candidates: await page.locator("section.pack .licence .candidate[data-file]").evaluateAll((els) => els.map((e) => e.getAttribute("data-file") ?? "")),
    candidateLinks: await page.locator("section.pack .licence .candidate a[href]").evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? "")),
    candidateIDs: (info.candidates ?? []).map((c) => info.ids[c] ?? ""),
    nested: await page.locator("section.pack .nested a[href]").evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? "")),
    nestedKey: "", nestedPath: "", nestedHeading: "", nestedTiles: [], backKey: "", reloadedKey: "",
  };
  await shot(page, "open-town");
  await page.locator("section.pack .nested a[href]").first().click();
  await shownPack(page, extrasKey);
  out.nestedKey = await packKey(page);
  out.nestedPath = await path(page);
  out.nestedHeading = await heading(page);
  out.nestedTiles = await tiles(page, "section.pack");
  await shot(page, "open-extras");
  await page.goBack();
  await shownPack(page, townKey);
  out.backKey = await packKey(page);
  await page.goForward();
  await shownPack(page, extrasKey);
  await page.reload();
  await shownPack(page, extrasKey);
  out.reloadedKey = await packKey(page);
  return out;
}

async function licence(page: Page): Promise<Licensed> {
  await openPack(page, townKey);
  await page.waitForSelector('section.pack .licence .candidate[data-file="Licence.md"] input[type="radio"]');
  const info = await api<{ ids: Record<string, string> }>(`/api/packs/${encodeURIComponent(townKey)}`);
  const out: Licensed = {
    confirm: null, fileHref: "", fileText: "", fileID: info.ids["Licence.md"] ?? "", candidatesAfter: -1, reloadedHref: "",
    none: null, noneText: "", labelText: "", reloadedNone: false, reloadedLabel: "",
  };
  await page.locator('section.pack .licence .candidate[data-file="Licence.md"] input[type="radio"]').check();
  out.confirm = await sent(page, `/api/packs/${townKey}/licence`, () => page.locator("section.pack .licence button.confirm-licence").click());
  await page.waitForSelector("section.pack .licence a.licence-file");
  out.fileHref = (await page.locator("section.pack .licence a.licence-file").getAttribute("href")) ?? "";
  out.fileText = ((await page.locator("section.pack .licence a.licence-file").textContent()) ?? "").trim();
  out.candidatesAfter = await page.locator("section.pack .licence .candidate").count();
  await shot(page, "licence-confirmed");
  await page.reload();
  await page.waitForSelector(`section.pack[data-key="${townKey}"] .licence a.licence-file`);
  out.reloadedHref = (await page.locator("section.pack .licence a.licence-file").getAttribute("href")) ?? "";

  await openPack(page, extrasKey);
  await page.locator('section.pack .licence .no-licence input[type="radio"]').check();
  await page.locator("section.pack .licence input.licence-label-input").fill("CC0");
  out.none = await sent(page, `/api/packs/${extrasKey}/licence`, () => page.locator("section.pack .licence button.confirm-licence").click());
  await page.waitForSelector("section.pack .licence .licence-none");
  out.noneText = ((await page.locator("section.pack .licence .licence-none").textContent()) ?? "").trim();
  out.labelText = ((await page.locator("section.pack .licence .licence-label").textContent()) ?? "").trim();
  await shot(page, "licence-none");
  await page.reload();
  await page.waitForSelector(`section.pack[data-key="${extrasKey}"] .licence .licence-none`);
  out.reloadedNone = (await page.locator("section.pack .licence .licence-none").count()) === 1;
  out.reloadedLabel = ((await page.locator("section.pack .licence .licence-label").textContent()) ?? "").trim();
  return out;
}

// openTile clicks the tile id on the pack page and opens it with Enter.
async function openTile(page: Page, id: string): Promise<void> {
  await page.locator(`section.pack .tile[data-id="${id}"]`).click();
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${id}"] dl.facts dd`);
}

async function tags(page: Page): Promise<Tagged> {
  const roof = await idOf("roof", townKey, "Tiles/roof.png");
  await openPack(page, townKey);
  const out: Tagged = {
    edit: null, packTags: [], roof, assetPath: "", assetTags: [], assetTagButtons: -1, packLink: "",
    backPath: "", backKey: "", backTags: [], linkedKey: "", linkBackPath: "", escapePath: "",
  };
  const field = page.locator("section.pack .tags input.tag-input");
  await field.fill("Medieval");
  out.edit = await sent(page, `/api/packs/${townKey}/tags`, () => field.press("Enter"));
  await page.waitForSelector('section.pack .tags .tag[data-tag="medieval"]');
  out.packTags = await words(page, "section.pack");
  await shot(page, "tags-pack");

  await openTile(page, roof);
  out.assetPath = await path(page);
  await page.waitForSelector('section.asset .tags .tag[data-tag="medieval"]');
  out.assetTags = await words(page, "section.asset");
  out.assetTagButtons = await page.locator('section.asset .tags .tag[data-tag="medieval"] button').count();
  out.packLink = (await page.locator("section.asset a.open-pack").getAttribute("href")) ?? "";
  await shot(page, "tags-asset");

  await page.goBack();
  await shownPack(page, townKey);
  out.backPath = await path(page);
  out.backKey = await packKey(page);
  out.backTags = await words(page, "section.pack");

  await openTile(page, roof);
  await page.locator("section.asset a.open-pack").click();
  await shownPack(page, townKey);
  out.linkedKey = await packKey(page);
  await page.goBack();
  await page.waitForSelector(`section.asset[data-id="${roof}"]`);
  out.linkBackPath = await path(page);

  await openPack(page, townKey);
  await openTile(page, roof);
  await page.keyboard.press("Escape");
  await shownPack(page, townKey);
  out.escapePath = await path(page);
  return out;
}

async function chipTags(page: Page): Promise<string[]> {
  return page.locator(".tag-mark").evaluateAll((els) => els.map((e) => e.getAttribute("data-tag") ?? ""));
}

// tilesFor waits for the grid to show n tiles and returns their ids.
async function tilesFor(page: Page, n: number): Promise<string[]> {
  await page.waitForFunction((want) => document.querySelectorAll(".tile[data-id]").length === want, n);
  return tiles(page, "body");
}

async function chip(page: Page): Promise<Chipped> {
  // tagged here too, so the scenario stands alone: a word added twice is added once.
  await api(`/api/packs/${encodeURIComponent(townKey)}/tags`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ words: ["medieval"] }),
  });
  const tagHits = await hitIDs("tag=medieval");
  const roofHits = await hitIDs("q=roof");
  const townRoof = await idOf("roof", townKey, "Tiles/roof.png");
  await openPack(page, townKey);
  await page.locator('section.pack .tags .tag[data-tag="medieval"] a.tag-search').click();
  await page.waitForFunction(() => location.pathname === "/");
  await page.waitForSelector('.tag-mark[data-tag="medieval"]');
  const out: Chipped = {
    tagURL: await page.evaluate(() => location.pathname + location.search),
    chip: await chipTags(page),
    tiles: await tilesFor(page, tagHits.length),
    tagHits, roofURL: "", roofTiles: [], townRoof, clearedURL: "", clearedChips: -1, clearedTiles: [], roofHits,
    loadedChip: [], loadedTiles: [],
  };
  await shot(page, "chip-tag");
  const bar = page.locator('header input[type="search"]');
  await bar.fill("roof");
  await bar.press("Enter");
  await page.waitForFunction(() => new URLSearchParams(location.search).get("q") === "roof");
  out.roofURL = await page.evaluate(() => location.pathname + location.search);
  out.roofTiles = await tilesFor(page, 1);
  await page.locator('.tag-mark[data-tag="medieval"]').click();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has("tag"));
  out.clearedURL = await page.evaluate(() => location.pathname + location.search);
  out.clearedChips = await page.locator(".tag-mark").count();
  out.clearedTiles = await tilesFor(page, roofHits.length);
  await shot(page, "chip-cleared");
  await page.goto(`${url}/?q=roof&tag=medieval`);
  await page.waitForSelector('.tag-mark[data-tag="medieval"]');
  out.loadedChip = await chipTags(page);
  out.loadedTiles = await tilesFor(page, 1);
  return out;
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { open, licence, tags, chip };

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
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
