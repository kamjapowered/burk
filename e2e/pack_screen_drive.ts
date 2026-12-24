// pack_screen_drive.ts: steers the pack page's grid side (decisions/0013,
// docs/design.md: the tabs with the pack's counts, the heading, the grid,
// about with its tags, the keys) in the chromium headless shell through
// playwright-core, pinned in the import (decisions/0009), through one
// scenario, at the figma frames' size, and prints one json report on
// stdout. pack_screen.test.ts runs it with bun run. the page is
// pack_page.ts's.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/pack_screen_drive.ts <url> <scenario>
//
// scenarios, on gen's root (pack_screen.test.ts tags the town pack cozy
// first):
//
//	page  the town pack's page: tabs, heading, grid, layout, about, keys;
//	      then pickup.zip's and sounds' about
//	kind  the town pack's image tab, a reload, the all tab
//	keys  a click on a town slot and x; escape on the page loaded; escape
//	      on the page opened from an asset's open pack
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { bagCount, boxOf, textOf, tokens, viewport, watch, type Box, type Tokens } from "./asset_page";
import { openPack, packKeys, shownPack, tabsOf, tileIDs, type Tab } from "./pack_page";

const townKey = "assets/town pack.zip";

// About is section.about as shown.
export interface About {
  heading: string;
  facts: [string, string][];
  tags: { tag: string; text: string; search: string; remove: boolean; frame: boolean; color: string }[];
  tagField: { label: string; cap: string } | null;
  nested: string[]; // the .nested a hrefs
}

// Paged is the page scenario's report.
export interface Paged {
  tokens: Tokens;
  counts: Record<string, number>; // /api/search?pack=<town>'s counts
  total: number; // and its total
  hits: string[]; // its hit ids, sorted
  info: { name: string; size: number }; // /api/packs/<town>
  tabs: Tab[];
  tablist: boolean; // the tabs sit in a .tabs[role=tablist] inside section.pack
  heading: { jar: boolean; name: string; count: string };
  tiles: string[];
  tabsBox: Box;
  panelBox: Box;
  sideBox: Box;
  headings: string[]; // each side section's first h2
  frames: boolean; // every side section is .frame
  about: About;
  keys: [string, string][];
  pickup: About;
  sounds: About;
  soundsSize: number; // /api/packs/<sounds>'s size
  pickupSize: number;
}

// Kinded is the kind scenario's report.
export interface Kinded {
  all: Tab[]; // the tabs before
  imageURL: string; // location.pathname + search after the image tab
  image: Tab[];
  imageKinds: string[]; // the tiles' data-kind then
  imageHeading: string; // .heading .count then
  reloaded: Tab[]; // after a reload
  reloadedKinds: string[];
  againURL: string; // after the all tab
  again: Tab[];
  againTiles: number;
}

// Keyed is the keys scenario's report.
export interface Keyed {
  before: string; // the bar's bag counter
  afterX: string; // after a click on a slot and x
  stored: string; // sessionStorage["burk.selection"] then
  clicked: string; // the slot's id
  escapeLoaded: string; // location.pathname after escape on the page loaded
  asset: string; // the town's roof.png id
  escapeFollowed: string; // location.pathname after escape on the page opened from that asset
}

export interface Report {
  errors: string[];
  failure: string;
  result: Paged | Kinded | Keyed | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function api<T>(path: string): Promise<T> {
  const res = await fetch(url + path);
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  return (await res.json()) as T;
}

async function about(page: Page): Promise<About> {
  return page.evaluate(() => {
    const text = (el: Element | null | undefined) => (el?.textContent ?? "").trim();
    const s = document.querySelector("section.pack aside.side section.about");
    const input = s?.querySelector("input.tag-input") ?? null;
    const field = input?.closest(".field") ?? null;
    return {
      heading: text(s?.querySelector("h2")),
      facts: [...(s?.querySelectorAll("dl.facts dt") ?? [])].map((dt): [string, string] => [text(dt), text(dt.nextElementSibling)]),
      tags: [...(s?.querySelectorAll(".tags .tag[data-tag]") ?? [])].map((t) => ({
        tag: t.getAttribute("data-tag") ?? "",
        text: text(t),
        search: t.querySelector("a.tag-search")?.getAttribute("href") ?? "",
        remove: t.querySelector("button") !== null,
        frame: t.classList.contains("mark") && t.classList.contains("frame"),
        color: getComputedStyle(t).color,
      })),
      tagField: field === null ? null : { label: text(field.querySelector(".field-label")), cap: text(field.querySelector(".keycap")) },
      nested: [...(s?.querySelectorAll(".nested a[href]") ?? [])].map((a) => a.getAttribute("href") ?? ""),
    };
  });
}

async function pageScenario(page: Page): Promise<Paged> {
  const body = await api<{ total: number; counts: Record<string, number>; hits: { id: string }[] }>(
    `/api/search?pack=${encodeURIComponent(townKey)}&limit=200`,
  );
  const info = await api<{ name: string; size: number }>(`/api/packs/${encodeURIComponent(townKey)}`);
  await openPack(page, url, townKey);
  await page.waitForFunction(() => document.querySelectorAll("section.pack aside.side section.keys .key").length > 0).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  const side = await page.evaluate(() => {
    const aside = document.querySelector("section.pack aside.side");
    const sections = [...(aside?.querySelectorAll(":scope > section") ?? [])];
    return {
      headings: sections.map((s) => (s.querySelector("h2")?.textContent ?? "").trim()),
      frames: sections.length > 0 && sections.every((s) => s.classList.contains("frame")),
      tablist: document.querySelector('section.pack .tabs[role="tablist"] button.tab') !== null,
      jar: document.querySelector("section.pack .panel.frame .heading .sprite-jar") !== null,
    };
  });
  const out: Paged = {
    tokens: await tokens(page),
    counts: body.counts,
    total: body.total,
    hits: body.hits.map((h) => h.id).sort(),
    info,
    tabs: await tabsOf(page),
    tablist: side.tablist,
    heading: {
      jar: side.jar,
      name: await textOf(page, "section.pack .panel.frame .heading h2"),
      count: await textOf(page, "section.pack .panel.frame .heading .count"),
    },
    tiles: await tileIDs(page),
    tabsBox: await boxOf(page, "section.pack .tabs"),
    panelBox: await boxOf(page, "section.pack .panel.frame"),
    sideBox: await boxOf(page, "section.pack aside.side"),
    headings: side.headings,
    frames: side.frames,
    about: await about(page),
    keys: await packKeys(page),
    pickup: { heading: "", facts: [], tags: [], tagField: null, nested: [] },
    sounds: { heading: "", facts: [], tags: [], tagField: null, nested: [] },
    soundsSize: (await api<{ size: number }>(`/api/packs/${encodeURIComponent("assets/sounds")}`)).size,
    pickupSize: (await api<{ size: number }>(`/api/packs/${encodeURIComponent("assets/pickup.zip")}`)).size,
  };
  await shot(page, "page-town");
  await openPack(page, url, "assets/pickup.zip");
  out.pickup = await about(page);
  await openPack(page, url, "assets/sounds");
  out.sounds = await about(page);
  return out;
}

async function kindsOfTiles(page: Page): Promise<string[]> {
  return page.locator("section.pack .tile[data-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind") ?? ""));
}

async function kindScenario(page: Page): Promise<Kinded> {
  await openPack(page, url, townKey);
  const out: Kinded = {
    all: await tabsOf(page), imageURL: "", image: [], imageKinds: [], imageHeading: "",
    reloaded: [], reloadedKinds: [], againURL: "", again: [], againTiles: -1,
  };
  const image = page.locator('section.pack button.tab[data-kind="image"]');
  if ((await image.count()) === 0) return out;
  await image.click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("kind") === "image");
  await page.waitForFunction(() => [...document.querySelectorAll("section.pack .tile[data-id]")].every((t) => t.getAttribute("data-kind") === "image"));
  out.imageURL = await page.evaluate(() => location.pathname + location.search);
  out.image = await tabsOf(page);
  out.imageKinds = await kindsOfTiles(page);
  out.imageHeading = await textOf(page, "section.pack .panel.frame .heading .count");
  await shot(page, "kind-image");
  await page.reload();
  await shownPack(page, townKey);
  out.reloaded = await tabsOf(page);
  out.reloadedKinds = await kindsOfTiles(page);
  await page.locator('section.pack button.tab[data-kind="all"]').click();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has("kind"));
  await page.waitForFunction(() => document.querySelectorAll("section.pack .tile[data-id]").length === 6);
  out.againURL = await page.evaluate(() => location.pathname + location.search);
  out.again = await tabsOf(page);
  out.againTiles = await page.locator("section.pack .tile[data-id]").count();
  return out;
}

async function keysScenario(page: Page): Promise<Keyed> {
  const roofs = await api<{ hits: { id: string; pack: string; path: string }[] }>(`/api/search?q=roof&limit=200`);
  const roof = roofs.hits.find((h) => h.pack === townKey && h.path === "Tiles/roof.png")?.id ?? "";
  await openPack(page, url, townKey);
  const out: Keyed = { before: await bagCount(page), afterX: "", stored: "", clicked: roof, escapeLoaded: "", asset: roof, escapeFollowed: "" };
  await page.locator(`section.pack .tile[data-id="${roof}"]`).click();
  await page.keyboard.press("x");
  await page.waitForTimeout(200);
  out.afterX = await bagCount(page);
  out.stored = await page.evaluate(() => sessionStorage.getItem("burk.selection") ?? "");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  out.escapeLoaded = await page.evaluate(() => location.pathname);
  await page.goto(`${url}/a/${roof}`);
  await page.waitForSelector(`section.asset[data-id="${roof}"] a.open-pack`);
  await page.locator("section.asset a.open-pack").click();
  await shownPack(page, townKey);
  await page.locator(`section.pack .tile[data-id="${roof}"]`).click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  out.escapeFollowed = await page.evaluate(() => location.pathname);
  return out;
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { page: pageScenario, kind: kindScenario, keys: keysScenario };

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
