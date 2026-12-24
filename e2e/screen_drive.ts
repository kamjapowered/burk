// screen_drive.ts: steers the search screen (decisions/0013, docs/design.md)
// in the chromium headless shell through playwright-core, locked by bun.lock (decisions/0028), through one scenario, and prints one json report
// on stdout. screen.test.ts runs it with bun run, at the figma frames' size,
// 1440×900.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/screen_drive.ts <url> <scenario> [<frames dir>]
//
// the page, as the scenarios read it:
//
//	header.bar                         the bar, on every screen
//	  .logo                            the jar and "burk"
//	  .field                           a labelled field: its .field-label,
//	                                   then the control
//	    input[type=search]             find; a .keycap "/" in its field
//	    select.pack-filter             the pack select; option "" all packs
//	  .counter[data-counter=<c>]       c is assets, packs or bag: a
//	                                   .counter-n (the number) and a
//	                                   .counter-label; the bag's is an
//	                                   a[href="/export"]
//	main                               the main panel's column
//	  .tabs[role=tablist]              the kind tabs
//	    button.tab.frame[role=tab]     data-kind all, then each kind: a
//	                                   .tab-label and a .tab-count; the active
//	                                   one aria-selected="true" and .tab-on
//	  .panel.frame                     the panel the tabs join
//	    .count                         the heading: "n found", or "n assets"
//	                                   with no words and no tag
//	    button.mark.tag-mark[data-tag] the tag filter, removable: a click
//	                                   clears it
//	    .grid  .tile[data-id]          a slot: data-kind, data-index, a .face.frame (128
//	                                   px; .selected when selected) and a
//	                                   .name; .in-bag with a .bag-mark when
//	                                   the asset is in the bag
//	    .nothing                       nothing found's line
//	aside.side                         the side column, 336 px
//	  section.chosen.frame[data-id]    the selected asset, while one is: h2
//	                                   its name, dl.facts (dt, dd),
//	                                   button.open and button.put-in-bag,
//	                                   each .frame.pressable with a .keycap
//	  section.bag.frame                h2 "bag", .bag-count, .bag-slot each
//	                                   (data-id when it holds one), and
//	                                   a[href="/export"] "export to a game"
//	  section.keys.frame               h2 "keys", a .key per key: its .keycap
//	                                   and what it does
//
// scenarios, on gen's root (pickup.zip: q=pickup finds 10):
//
//	bar      the bar on /, an asset page, a pack page and /export, two
//	         assets in the bag
//	tabs     /?q=pickup, the image tab, the all tab; then
//	         /?q=pickup&tag=collectible and its mark clicked
//	slots    /?q=pickup: each slot, the grid's pitch; a click, then x
//	side     /?q=pickup: the side before and after a click, put in bag,
//	         x twice, door_open.png's licence, export to a game, open
//	keys     /?q=pickup: the keys panel and /; /?q=rain: a click on
//	         sounds' rain.wav and space (gen's ogg is a header only, which
//	         chromium will not play);
//	         the start screen's keys
//	states   / (start: every asset), its audio tab, the pack select alone
//	         on pickup.zip, and /?q=zzzz (nothing found)
//	shots    every search frame, light and dark, into <frames dir>
import { chromium, type Browser, type Page } from "playwright-core";
import { thumbMiss } from "./asset_page";
import { join } from "node:path";

// Box is an element's bounding box, in css px.
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Counter is one .counter as shown.
export interface Counter {
  n: string;
  label: string;
  href: string; // its href, "" when it is no link
}

// Bar is header.bar as shown on one page.
export interface Bar {
  path: string;
  logo: string;
  fields: string[]; // each .field-label's text, in order
  findKeycap: string; // the .keycap text in find's field
  searchInField: boolean; // input[type=search] is inside a .field
  packInField: boolean; // select.pack-filter is inside a .field
  packFirst: string; // the pack select's first option: its text
  counters: Record<string, Counter>;
  box: Box;
  background: string; // computed
  borderBottom: string; // computed width and colour: "2px rgb(…)"
}

// Tokens are the 11 tokens as rgb(), as the page computes them.
export type Tokens = Record<string, string>;

export interface Barred {
  tokens: Tokens;
  bag: string[]; // the ids put in the bag
  bars: Bar[];
}

// Tab is one button.tab as shown.
export interface Tab {
  kind: string;
  label: string;
  count: string;
  role: string;
  selected: string; // aria-selected
  on: boolean; // .tab-on
  frame: boolean; // .frame
  background: string;
}

export interface Tabbed {
  tokens: Tokens;
  inTablist: boolean; // every tab is inside .tabs[role=tablist]
  all: Tab[]; // /?q=pickup
  heading: string; // its .count
  image: Tab[]; // once the image tab is clicked
  imageURL: string; // location.search then
  imageHeading: string;
  imageKinds: string[]; // the data-kind of every .tile then
  again: Tab[]; // once the all tab is clicked
  againURL: string;
  mark: { tag: string; text: string; inHeader: boolean; inPanel: boolean; color: string; frame: boolean }[];
  markHeading: string;
  clearedURL: string; // after a click on the mark
  clearedMarks: number;
}

// Slot is one .tile as shown.
export interface Slot {
  id: string;
  kind: string;
  name: string;
  face: string; // the face's text
  img: string; // its img's src, "" without one
  rendering: string; // the img's image-rendering
  faceFrame: boolean;
  tile: Box;
  faceBox: Box;
  nameBox: Box;
  nameColor: string;
  nameFont: string; // first family and size: "Karla 11px"
}

export interface Slotted {
  tokens: Tokens;
  slots: Slot[];
  clickedSelected: string[]; // ids of tiles whose .face is .selected after a click on the gem
  selectedTile: string[]; // ids of .tile.selected then
  selectedEdge: string; // the selected face's computed border-top-color
  inBagBefore: string[]; // ids of .tile.in-bag before x
  inBag: string[]; // and after x on the gem
  bagMark: boolean; // the gem's .bag-mark is visible then
}

// Side is aside.side as shown.
export interface Side {
  box: Box;
  headings: string[]; // each section's h2, in order
  frames: boolean; // every section is .frame
  chosen: {
    id: string;
    terms: string[];
    facts: string[];
    open: string; // button.open's text
    put: string; // button.put-in-bag's text
    openCap: string; // its .keycap
    putCap: string;
    pressable: boolean; // both .frame.pressable
  } | null;
  bagCount: string;
  bagSlots: number;
  bagIDs: string[]; // the data-id of each .bag-slot holding one, in order
  bagImgs: string[]; // their img srcs, "" without one
  exportText: string;
  exportBackground: string;
  exportColor: string;
  keys: [string, string][]; // each .key: its keycap, then the rest of its text
}

export interface Sided {
  tokens: Tokens;
  ids: { gem: string; ogg: string; coin: string; door: string };
  viewport: { width: number; height: number };
  barBox: Box;
  panelBox: Box; // main .panel
  before: Side; // no slot selected
  gem: Side; // the gem clicked
  ogg: Side; // the ogg clicked
  put: Side; // the ogg put in bag with the button
  barBag: string; // the bar's bag .counter-n then
  three: Side; // the gem and the coin added with x
  door: Side; // /?q=door_open, door_open.png clicked
  exportPath: string; // after export to a game
  openPath: string; // after a click on the chosen's open
}

export interface Keyed {
  keys: [string, string][];
  slashFocused: boolean;
  wavID: string;
  playing: boolean; // an <audio> playing /raw/<wav id> after space
  scrolled: number; // the grid's scrollTop after space: space does not scroll
  startKeys: [string, string][];
}

export interface Stated {
  start: {
    tabs: string[]; // each tab's kind and count: "all 10,041"
    selected: string[]; // the kinds of the tabs aria-selected="true"
    heading: string;
    tiles: number;
    first: string; // the data-id of the slot at data-index 0
    old: number; // main .start elements: the old start's words
    keys: [string, string][];
    headings: string[];
  };
  audio: { search: string; heading: string; first: string; kinds: string[] }; // the audio tab clicked on /
  pack: { search: string; heading: string; tabs: string[]; ids: string[] }; // pickup.zip picked in the pack select on /
  nothing: { tabs: string[]; heading: string; text: string; tiles: number; keys: [string, string][] };
}

export interface Shot {
  frame: string; // the figma frame's name
  file: string; // the screenshot written
  barBackground: string;
  bodyBackground: string;
}

export interface Shotted {
  shots: Shot[];
}

export interface Report {
  errors: string[];
  failure: string;
  result: Barred | Tabbed | Slotted | Sided | Keyed | Stated | Shotted | null;
}

const [url, scenario, frames] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";
const viewport = { width: 1440, height: 900 };

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

// idOf asks the server for the id of the asset at path in pack among the
// hits of words.
async function idOf(words: string, pack: string, path: string): Promise<string> {
  const res = await fetch(`${url}/api/search?q=${encodeURIComponent(words)}&limit=200`);
  const body = (await res.json()) as { hits: { id: string; pack: string; path: string }[] };
  const hit = body.hits.find((h) => h.pack === pack && h.path === path);
  if (hit === undefined) throw new Error(`no asset ${pack}!/${path} among the hits of ${words}`);
  return hit.id;
}

async function tokens(page: Page): Promise<Tokens> {
  return page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const name of ["bg", "surface", "tile", "check", "edge", "ink", "muted", "accent", "on-accent", "new", "there"]) {
      const probe = document.createElement("div");
      probe.style.color = `var(--${name})`;
      document.body.appendChild(probe);
      out[name] = getComputedStyle(probe).color;
      probe.remove();
    }
    return out;
  });
}

// bagOf puts ids in the session's bag and reloads, so the page reads it.
async function bagOf(page: Page, ids: string[]): Promise<void> {
  await page.evaluate((ids) => sessionStorage.setItem("burk.selection", JSON.stringify(ids)), ids);
  await page.reload();
}

// tiles waits for n tiles in the grid.
async function tiles(page: Page, n: number): Promise<void> {
  await page.waitForFunction((n) => document.querySelectorAll(".tile[data-id]").length === n, n);
}

async function bar(page: Page): Promise<Bar> {
  await page.waitForSelector("header.bar .counter[data-counter=packs] .counter-n");
  await page.waitForFunction(() => (document.querySelector("header.bar [data-counter=packs] .counter-n")?.textContent ?? "0") !== "0");
  return page.evaluate(() => {
    const text = (el: Element | null) => (el?.textContent ?? "").trim();
    const header = document.querySelector("header.bar");
    if (header === null) throw new Error("no header.bar");
    const r = header.getBoundingClientRect();
    const s = getComputedStyle(header);
    const counters: Record<string, { n: string; label: string; href: string }> = {};
    for (const c of header.querySelectorAll(".counter[data-counter]")) {
      counters[c.getAttribute("data-counter") ?? ""] = {
        n: text(c.querySelector(".counter-n")),
        label: text(c.querySelector(".counter-label")),
        href: c.closest("a")?.getAttribute("href") ?? "",
      };
    }
    const find = header.querySelector('input[type="search"]');
    const pack = header.querySelector("select.pack-filter");
    return {
      path: location.pathname,
      logo: text(header.querySelector(".logo")),
      fields: [...header.querySelectorAll(".field .field-label")].map(text),
      findKeycap: text(find?.closest(".field")?.querySelector(".keycap") ?? null),
      searchInField: find?.closest(".field") != null,
      packInField: pack?.closest(".field") != null,
      packFirst: text(pack?.querySelector("option") ?? null),
      counters,
      box: { x: r.x, y: r.y, width: r.width, height: r.height },
      background: s.backgroundColor,
      borderBottom: `${s.borderBottomWidth} ${s.borderBottomColor}`,
    };
  });
}

async function barScenario(page: Page): Promise<Barred> {
  const gem = await idOf("pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const coin = await idOf("pickup_coin", "assets/pickup.zip", "Sprites/pickup_coin.png");
  await page.goto(url + "/");
  await bagOf(page, [gem, coin]);
  const bars: Bar[] = [await bar(page)];
  await shot(page, "bar-start");
  for (const path of [`/a/${gem}`, `/p/${encodeURIComponent("assets/pickup.zip")}`, "/export"]) {
    await page.goto(url + path);
    bars.push(await bar(page));
  }
  return { tokens: await tokens(page), bag: [gem, coin], bars };
}

async function tabsOf(page: Page): Promise<Tab[]> {
  return page.locator("button.tab").evaluateAll((els) =>
    els.map((e) => ({
      kind: e.getAttribute("data-kind") ?? "",
      label: (e.querySelector(".tab-label")?.textContent ?? "").trim(),
      count: (e.querySelector(".tab-count")?.textContent ?? "").trim(),
      role: e.getAttribute("role") ?? "",
      selected: e.getAttribute("aria-selected") ?? "",
      on: e.classList.contains("tab-on"),
      frame: e.classList.contains("frame"),
      background: getComputedStyle(e).backgroundColor,
    })),
  );
}

async function heading(page: Page): Promise<string> {
  return ((await page.locator("main .panel .count").textContent()) ?? "").trim();
}

async function headingIs(page: Page, want: string): Promise<string> {
  await page.waitForFunction((want) => (document.querySelector("main .panel .count")?.textContent ?? "").trim() === want, want);
  return heading(page);
}

async function tabsScenario(page: Page): Promise<Tabbed> {
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  const all = await tabsOf(page);
  const inTablist = await page.evaluate(() =>
    [...document.querySelectorAll("button.tab")].every((t) => t.closest('.tabs[role="tablist"]') !== null),
  );
  const head = await heading(page);
  await page.locator('button.tab[data-kind="image"]').click();
  const imageHeading = await headingIs(page, "4 found");
  await tiles(page, 4);
  await shot(page, "tabs-image");
  const image = await tabsOf(page);
  const imageURL = await page.evaluate(() => location.search);
  const imageKinds = await page.locator(".tile[data-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind") ?? ""));
  await page.locator('button.tab[data-kind="all"]').click();
  await headingIs(page, "10 found");
  const again = await tabsOf(page);
  const againURL = await page.evaluate(() => location.search);
  await page.goto(url + "/?q=pickup&tag=collectible");
  await page.waitForSelector('.tag-mark[data-tag="collectible"]');
  const markHeading = await heading(page);
  const mark = await page.locator(".tag-mark").evaluateAll((els) =>
    els.map((e) => ({
      tag: e.getAttribute("data-tag") ?? "",
      text: (e.textContent ?? "").trim(),
      inHeader: e.closest("header") !== null,
      inPanel: e.closest("main .panel") !== null,
      color: getComputedStyle(e).color,
      frame: e.classList.contains("frame"),
    })),
  );
  await shot(page, "tag-mark");
  await page.locator('.tag-mark[data-tag="collectible"]').click();
  await page.waitForFunction(() => !location.search.includes("tag="));
  await tiles(page, 10);
  return {
    tokens: await tokens(page),
    inTablist,
    all,
    heading: head,
    image,
    imageURL,
    imageHeading,
    imageKinds,
    again,
    againURL,
    mark,
    markHeading,
    clearedURL: await page.evaluate(() => location.search),
    clearedMarks: await page.locator(".tag-mark").count(),
  };
}

async function slotsScenario(page: Page): Promise<Slotted> {
  const gem = await idOf("pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".tile img")].every((i) => i.complete));
  const slots = await page.locator(".tile[data-id]").evaluateAll((els) =>
    els.map((e) => {
      const box = (el: Element | null) => {
        const r = el?.getBoundingClientRect();
        return { x: r?.x ?? -1, y: r?.y ?? -1, width: r?.width ?? -1, height: r?.height ?? -1 };
      };
      const face = e.querySelector(".face");
      const name = e.querySelector(".name");
      const img = face?.querySelector("img") ?? null;
      const ns = name === null ? null : getComputedStyle(name);
      return {
        id: e.getAttribute("data-id") ?? "",
        kind: e.getAttribute("data-kind") ?? "",
        name: (name?.textContent ?? "").trim(),
        face: (face?.textContent ?? "").trim(),
        img: img?.getAttribute("src") ?? "",
        rendering: img === null ? "" : getComputedStyle(img).imageRendering,
        faceFrame: face?.classList.contains("frame") ?? false,
        tile: box(e),
        faceBox: box(face),
        nameBox: box(name),
        nameColor: ns?.color ?? "",
        nameFont: ns === null ? "" : `${ns.fontFamily.split(",")[0].trim().replace(/["']/g, "")} ${ns.fontSize}`,
      };
    }),
  );
  const inBagBefore = await page.locator(".tile.in-bag").evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? ""));
  await page.locator(`.tile[data-id="${gem}"]`).click();
  const clickedSelected = await page.locator(".tile").evaluateAll((els) =>
    els.filter((e) => e.querySelector(".face.frame.selected") !== null).map((e) => e.getAttribute("data-id") ?? ""),
  );
  const selectedTile = await page.locator(".tile.selected").evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? ""));
  const selectedEdge = await page.locator(`.tile[data-id="${gem}"] .face`).evaluate((e) => getComputedStyle(e).borderTopColor);
  await page.keyboard.press("x");
  await page.waitForSelector(`.tile.in-bag[data-id="${gem}"]`);
  await shot(page, "slots-in-bag");
  return {
    tokens: await tokens(page),
    slots,
    clickedSelected,
    selectedTile,
    selectedEdge,
    inBagBefore,
    inBag: await page.locator(".tile.in-bag").evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? "")),
    bagMark: await page.locator(`.tile[data-id="${gem}"] .bag-mark`).isVisible(),
  };
}

async function side(page: Page): Promise<Side> {
  return page.evaluate(() => {
    const text = (el: Element | null) => (el?.textContent ?? "").trim();
    const aside = document.querySelector("aside.side");
    if (aside === null) throw new Error("no aside.side");
    const r = aside.getBoundingClientRect();
    const chosen = aside.querySelector("section.chosen");
    const open = chosen?.querySelector("button.open") ?? null;
    const put = chosen?.querySelector("button.put-in-bag") ?? null;
    const pressable = (el: Element | null) => el !== null && el.classList.contains("frame") && el.classList.contains("pressable");
    const exp = aside.querySelector('section.bag a[href="/export"]');
    const es = exp === null ? null : getComputedStyle(exp);
    const filled = [...aside.querySelectorAll("section.bag .bag-slot[data-id]")];
    return {
      box: { x: r.x, y: r.y, width: r.width, height: r.height },
      headings: [...aside.querySelectorAll(":scope > section")].map((s) => text(s.querySelector("h2"))),
      frames: [...aside.querySelectorAll(":scope > section")].every((s) => s.classList.contains("frame")),
      chosen:
        chosen === null
          ? null
          : {
              id: chosen.getAttribute("data-id") ?? "",
              terms: [...chosen.querySelectorAll("dl.facts dt")].map(text),
              facts: [...chosen.querySelectorAll("dl.facts dd")].map(text),
              open: text(open),
              put: text(put),
              openCap: text(open?.querySelector(".keycap") ?? null),
              putCap: text(put?.querySelector(".keycap") ?? null),
              pressable: pressable(open) && pressable(put),
            },
      bagCount: text(aside.querySelector("section.bag .bag-count")),
      bagSlots: aside.querySelectorAll("section.bag .bag-slot").length,
      bagIDs: filled.map((s) => s.getAttribute("data-id") ?? ""),
      bagImgs: filled.map((s) => s.querySelector("img")?.getAttribute("src") ?? ""),
      exportText: text(exp),
      exportBackground: es?.backgroundColor ?? "",
      exportColor: es?.color ?? "",
      keys: [...aside.querySelectorAll("section.keys .key")].map((k): [string, string] => {
        const cap = text(k.querySelector(".keycap"));
        const all = text(k);
        return [cap, all.slice(all.indexOf(cap) + cap.length).trim()];
      }),
    };
  });
}

async function boxOf(page: Page, selector: string): Promise<Box> {
  const b = await page.locator(selector).first().boundingBox();
  return { x: b?.x ?? -1, y: b?.y ?? -1, width: b?.width ?? -1, height: b?.height ?? -1 };
}

async function chosenIs(page: Page, id: string): Promise<void> {
  await page.waitForSelector(`aside.side section.chosen[data-id="${id}"] dl.facts dd`);
  await page.waitForFunction(() => [...document.querySelectorAll("aside.side section.chosen dl.facts dd")].every((d) => (d.textContent ?? "").trim() !== ""));
}

async function bagHolds(page: Page, n: number): Promise<void> {
  await page.waitForFunction((n) => document.querySelectorAll("aside.side section.bag .bag-slot[data-id]").length === n, n);
}

async function sideScenario(page: Page): Promise<Sided> {
  const ids = {
    gem: await idOf("pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png"),
    ogg: await idOf("pickup_coin_01", "assets/pickup.zip", "Audio/pickup_coin_01.ogg"),
    coin: await idOf("pickup_coin", "assets/pickup.zip", "Sprites/pickup_coin.png"),
    door: await idOf("door_open", "assets/kenney.zip", "Sprites/door_open.png"),
  };
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  const barBox = await boxOf(page, "header.bar");
  const panelBox = await boxOf(page, "main .panel");
  const before = await side(page);
  await page.locator(`.tile[data-id="${ids.gem}"]`).click();
  await chosenIs(page, ids.gem);
  const gem = await side(page);
  await page.locator(`.tile[data-id="${ids.ogg}"]`).click();
  await chosenIs(page, ids.ogg);
  const ogg = await side(page);
  await page.locator("aside.side section.chosen button.put-in-bag").click();
  await bagHolds(page, 1);
  const put = await side(page);
  const barBag = ((await page.locator('header.bar [data-counter="bag"] .counter-n').textContent()) ?? "").trim();
  for (const id of [ids.gem, ids.coin]) {
    await page.locator(`.tile[data-id="${id}"]`).click();
    await page.keyboard.press("x");
  }
  await bagHolds(page, 3);
  const three = await side(page);
  await shot(page, "side-three");
  await page.goto(url + "/?q=door_open");
  await page.waitForSelector(`.tile[data-id="${ids.door}"]`);
  await page.locator(`.tile[data-id="${ids.door}"]`).click();
  await chosenIs(page, ids.door);
  const door = await side(page);
  await page.locator('aside.side section.bag a[href="/export"]').click();
  await page.waitForFunction(() => location.pathname === "/export");
  const exportPath = await page.evaluate(() => location.pathname);
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  await page.locator(`.tile[data-id="${ids.gem}"]`).click();
  await chosenIs(page, ids.gem);
  await page.locator("aside.side section.chosen button.open").click();
  await page.waitForFunction(() => location.pathname.startsWith("/a/"));
  return {
    tokens: await tokens(page),
    ids,
    viewport,
    barBox,
    panelBox,
    before,
    gem,
    ogg,
    put,
    barBag,
    three,
    door,
    exportPath,
    openPath: await page.evaluate(() => location.pathname),
  };
}

// everyShown waits for the start screen's grid: a slot, and the heading
// "n assets".
async function everyShown(page: Page): Promise<void> {
  await page.waitForSelector(".tile[data-id]");
  await page.waitForFunction(() => /^[\d,]+ assets?$/.test((document.querySelector("main .panel .count")?.textContent ?? "").trim()));
}

async function keysScenario(page: Page): Promise<Keyed> {
  const wav = await idOf("rain", "assets/sounds", "rain.wav");
  await page.goto(url + "/?q=pickup");
  await tiles(page, 10);
  const keys = (await side(page)).keys;
  await page.locator("main .panel").click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("/");
  const slashFocused = await page.evaluate(() => document.activeElement?.matches('input[type="search"]') ?? false);
  await page.goto(url + "/?q=rain");
  await tiles(page, 1);
  await page.locator(`.tile[data-id="${wav}"]`).click();
  await page.keyboard.press(" ");
  const playing = await page
    .waitForFunction(
      (id) => [...document.querySelectorAll("audio")].some((a) => !a.paused && a.currentSrc.endsWith(`/raw/${id}`)),
      wav,
      { timeout: 3_000 },
    )
    .then(() => true, () => false);
  const scrolled = await page.evaluate(() => document.querySelector(".grid")?.scrollTop ?? -1);
  await page.goto(url + "/");
  await everyShown(page);
  await page.waitForSelector("aside.side section.keys .key");
  return { keys, slashFocused, wavID: wav, playing, scrolled, startKeys: (await side(page)).keys };
}

async function statesScenario(page: Page): Promise<Stated> {
  const firstID = () => page.evaluate(() => document.querySelector('.tile[data-index="0"]')?.getAttribute("data-id") ?? "");
  const tabTexts = async () => (await tabsOf(page)).map((t) => `${t.kind} ${t.count}`);
  await page.goto(url + "/");
  await everyShown(page);
  const startSide = await side(page);
  const start = {
    tabs: await tabTexts(),
    selected: (await tabsOf(page)).filter((t) => t.selected === "true").map((t) => t.kind),
    heading: await heading(page),
    tiles: await page.locator(".tile[data-id]").count(),
    first: await firstID(),
    old: await page.locator("main .start").count(),
    keys: startSide.keys,
    headings: startSide.headings,
  };
  await shot(page, "start");
  await page.locator('button.tab[data-kind="audio"]').click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("kind") === "audio");
  await page.waitForFunction(() => [...document.querySelectorAll(".tile[data-id]")].every((e) => e.getAttribute("data-kind") === "audio"));
  await everyShown(page);
  const audio = {
    search: await page.evaluate(() => location.search),
    heading: await heading(page),
    first: await firstID(),
    kinds: [...new Set(await page.locator(".tile[data-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-kind") ?? "")))],
  };
  await page.goto(url + "/");
  await everyShown(page);
  await page.waitForFunction(() => document.querySelectorAll("select.pack-filter option").length > 1);
  await page.locator("select.pack-filter").selectOption("assets/pickup.zip");
  await page.waitForFunction(() => new URLSearchParams(location.search).get("pack") === "assets/pickup.zip");
  await tiles(page, 10);
  await everyShown(page);
  await shot(page, "start-pack");
  const pack = {
    search: await page.evaluate(() => location.search),
    heading: await heading(page),
    tabs: await tabTexts(),
    ids: (await page.locator(".tile[data-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-id") ?? ""))).sort(),
  };
  await page.goto(url + "/?q=zzzz");
  await headingIs(page, "0 found");
  await page.waitForSelector("main .nothing");
  const nothing = {
    tabs: (await tabsOf(page)).map((t) => `${t.kind} ${t.count}`),
    heading: await heading(page),
    text: ((await page.locator("main .nothing").textContent()) ?? "").trim(),
    tiles: await page.locator(".tile[data-id]").count(),
    keys: (await side(page)).keys,
  };
  await shot(page, "nothing");
  return { start, audio, pack, nothing };
}

// the search frames of figma's page 4 · screens, and the page each is.
const searchFrames: [string, string][] = [
  ["search · results", "/?q=pickup&tag=collectible"],
  ["search · one kind", "/?q=pickup&tag=collectible&kind=image"],
  ["search · start", "/"],
  ["search · nothing found", "/?q=pickpu"],
];

// fileOf is a frame's screenshot's file name: "burk / light / search ·
// results" is burk-light-search-results.png.
function fileOf(frame: string): string {
  return frame.replace(/ · | \/ /g, "-").replace(/ /g, "-") + ".png";
}

async function shotsScenario(browser: Browser): Promise<Shotted> {
  if (frames === undefined || frames === "") throw new Error("no frames folder given");
  const gem = await idOf("pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const bag = [
    await idOf("pickup_heart", "assets/pickup.zip", "Sprites/pickup_heart.png"),
    await idOf("pickup_chest", "assets/pickup.zip", "Sprites/pickup_chest.png"),
    gem,
  ];
  const out: Shot[] = [];
  for (const mode of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport, colorScheme: mode });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    watch(page);
    await page.goto(url + "/");
    await bagOf(page, bag);
    for (const [name, path] of searchFrames) {
      await page.goto(url + path);
      await page.waitForSelector("aside.side section.bag .bag-slot[data-id]");
      if (path.includes("q=pickup")) {
        await page.waitForSelector(`.tile[data-id="${gem}"]`);
        await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("img")].every((i) => i.complete));
        await page.locator(`.tile[data-id="${gem}"]`).click();
        await chosenIs(page, gem);
      } else if (path === "/") {
        await everyShown(page);
      } else {
        await page.waitForSelector("main .nothing");
      }
      await page.evaluate(() => document.fonts.ready);
      const frame = `burk / ${mode} / ${name}`;
      const file = join(frames, fileOf(frame));
      await page.screenshot({ path: file });
      const colours = await page.evaluate(() => ({
        bar: getComputedStyle(document.querySelector("header.bar") ?? document.body).backgroundColor,
        body: getComputedStyle(document.body).backgroundColor,
      }));
      out.push({ frame, file, barBackground: colours.bar, bodyBackground: colours.body });
    }
    await context.close();
  }
  return { shots: out };
}

function watch(page: Page): void {
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !thumbMiss(m)) report.errors.push(`console: ${m.text()}`);
  });
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = {
  bar: barScenario,
  tabs: tabsScenario,
  slots: slotsScenario,
  side: sideScenario,
  keys: keysScenario,
  states: statesScenario,
};

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  if (scenario === "shots") {
    report.result = await shotsScenario(browser);
  } else {
    const page = await browser.newPage({ viewport });
    // a step that cannot happen fails in seconds, well inside the test's timeout.
    page.setDefaultTimeout(5_000);
    watch(page);
    const run = scenarios[scenario];
    if (run === undefined) throw new Error(`no scenario ${scenario}: want one of shots, ${Object.keys(scenarios).join(", ")}`);
    report.result = await run(page);
  }
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
