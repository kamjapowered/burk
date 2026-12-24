// asset_side_drive.ts: steers the asset page's side column (decisions/0013,
// docs/design.md: the pack and its facts, put in bag, open pack, tags, keys)
// in the chromium headless shell through playwright-core, pinned in the
// import (decisions/0009), through one scenario, at the figma frames' size,
// and prints one json report on stdout. asset_side.test.ts runs it with bun
// run. the page is asset_page.ts's.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/asset_side_drive.ts <url> <scenario> [<frames dir>]
//
// scenarios, on gen's root (asset_side.test.ts tags pickup.zip collectible
// and pickup_gem_blue.png ui first):
//
//	pack   the side of pickup_gem_blue.png, sounds' rain.wav,
//	       pickup_pixel.ttf, pickup_crate.glb and pickup_extra.unitypackage
//	bag    put in bag on the gem, twice, then x on the .unitypackage, then
//	       open pack
//	shots  every asset frame, light and dark, into <frames dir>
import { chromium, type Browser, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { bagCount, boxOf, idOf, keysOf, openAsset, tokens, viewport, watch, type Box, type Tokens } from "./asset_page";

// Side is section.asset's aside.side as shown.
export interface Side {
  path: string; // the asset's path
  box: Box;
  headings: string[]; // each section's h2, in order
  frames: boolean; // every section is .frame
  jar: boolean; // the pack's heading holds a .sprite-jar
  terms: string[]; // the pack's dl.facts dt
  facts: string[]; // and dd
  put: { text: string; cap: string; pressable: boolean; primary: boolean; background: string; color: string } | null;
  open: { text: string; href: string; pressable: boolean } | null;
  tags: { tag: string; text: string; remove: boolean; frame: boolean; color: string }[];
  tagField: { label: string; input: boolean; cap: string } | null;
  keys: [string, string][];
}

export interface Packed {
  tokens: Tokens;
  ids: Record<string, string>;
  sizes: Record<string, number>; // each asset's size in bytes, from /api/assets
  names: Record<string, string>; // each pack key's name, from /api/packs
  gem: Side;
  wav: Side;
  font: Side;
  glb: Side;
  pkg: Side;
}

export interface Bagged {
  gem: string;
  before: string; // the bar's bag counter on the gem's page
  once: string; // after put in bag
  stored: string; // sessionStorage["burk.selection"] then
  twice: string; // after a second press, which takes it out
  pkgBefore: string; // on the .unitypackage's page
  pkgAfterX: string; // after x there
  pkgStored: string;
  openPath: string; // after open pack on the gem's page
}

export interface Shot {
  frame: string;
  file: string;
  barBackground: string;
  bodyBackground: string;
}

export interface Shotted {
  shots: Shot[];
}

export interface Report {
  errors: string[];
  failure: string;
  result: Packed | Bagged | Shotted | null;
}

const [url, scenario, frames] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

// the assets the scenarios open: their words, pack and path.
const assets: Record<string, [string, string, string]> = {
  gem: ["pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png"],
  wav: ["rain", "assets/sounds", "rain.wav"],
  font: ["pickup_pixel", "assets/pickup.zip", "Fonts/pickup_pixel.ttf"],
  glb: ["pickup_crate", "assets/pickup.zip", "Models/pickup_crate.glb"],
  other: ["pickup_sfx", "assets/pickup.zip", "Audio/pickup_sfx.flp"],
  pkg: ["pickup_extra", "assets/pickup.zip", "pickup_extra.unitypackage"],
  heart: ["pickup_heart", "assets/pickup.zip", "Sprites/pickup_heart.png"],
  chest: ["pickup_chest", "assets/pickup.zip", "Sprites/pickup_chest.png"],
};

async function ids(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, [words, pack, path]] of Object.entries(assets)) out[name] = await idOf(url, words, pack, path);
  return out;
}

async function side(page: Page, path: string): Promise<Side> {
  const box = await boxOf(page, "section.asset aside.side");
  const shown = await page.evaluate(() => {
    const text = (el: Element | null) => (el?.textContent ?? "").trim();
    const aside = document.querySelector("section.asset aside.side");
    if (aside === null) throw new Error("no section.asset aside.side");
    const sections = [...aside.querySelectorAll(":scope > section")];
    const pack = aside.querySelector("section.asset-pack");
    const put = pack?.querySelector("button.put-in-bag") ?? null;
    const open = pack?.querySelector("a.open-pack") ?? null;
    const has = (el: Element | null, ...cls: string[]) => el !== null && cls.every((c) => el.classList.contains(c));
    const ps = put === null ? null : getComputedStyle(put);
    const tags = aside.querySelector("section.tags");
    const input = tags?.querySelector("input.tag-input") ?? null;
    const field = input?.closest(".field") ?? null;
    return {
      headings: sections.map((s) => text(s.querySelector("h2"))),
      frames: sections.length > 0 && sections.every((s) => s.classList.contains("frame")),
      jar: pack?.querySelector(".heading .sprite-jar") != null,
      terms: [...(pack?.querySelectorAll("dl.facts dt") ?? [])].map(text),
      facts: [...(pack?.querySelectorAll("dl.facts dd") ?? [])].map(text),
      put:
        put === null || ps === null
          ? null
          : {
              text: text(put),
              cap: text(put.querySelector(".keycap")),
              pressable: has(put, "button", "frame", "pressable"),
              primary: has(put, "primary"),
              background: ps.backgroundColor,
              color: ps.color,
            },
      open: open === null ? null : { text: text(open), href: open.getAttribute("href") ?? "", pressable: has(open, "button", "frame", "pressable") },
      tags: [...(tags?.querySelectorAll(".tag[data-tag]") ?? [])].map((t) => ({
        tag: t.getAttribute("data-tag") ?? "",
        text: text(t),
        remove: t.querySelector("button") !== null,
        frame: has(t, "mark", "frame"),
        color: getComputedStyle(t).color,
      })),
      tagField:
        tags === null || tags === undefined
          ? null
          : { label: text(field?.querySelector(".field-label") ?? null), input: field !== null, cap: text(field?.querySelector(".keycap") ?? null) },
    };
  });
  return { path, box, ...shown, keys: await keysOf(page) };
}

async function sideOf(page: Page, id: string, path: string): Promise<Side> {
  await openAsset(page, url, id);
  await page.waitForFunction(() => document.querySelectorAll("section.asset aside.side section.keys .key").length > 0);
  return side(page, path);
}

async function packScenario(page: Page): Promise<Packed> {
  const all = await ids();
  const sizes: Record<string, number> = {};
  for (const [name, id] of Object.entries(all)) sizes[name] = ((await (await fetch(`${url}/api/assets/${id}`)).json()) as { size: number }).size;
  const packs = (await (await fetch(`${url}/api/packs`)).json()) as { key: string; name: string }[];
  const names = Object.fromEntries(packs.map((p) => [p.key, p.name]));
  const gem = await sideOf(page, all.gem, assets.gem[2]);
  await page.waitForSelector('section.asset section.tags .tag[data-tag="ui"]');
  const gemTagged = await side(page, assets.gem[2]);
  await shot(page, "side-gem");
  const out: Packed = {
    tokens: await tokens(page),
    ids: all,
    sizes,
    names,
    gem: { ...gem, tags: gemTagged.tags },
    wav: await sideOf(page, all.wav, assets.wav[2]),
    font: await sideOf(page, all.font, assets.font[2]),
    glb: await sideOf(page, all.glb, assets.glb[2]),
    pkg: await sideOf(page, all.pkg, assets.pkg[2]),
  };
  await shot(page, "side-pkg");
  return out;
}

async function stored(page: Page): Promise<string> {
  return page.evaluate(() => sessionStorage.getItem("burk.selection") ?? "");
}

async function bagScenario(page: Page): Promise<Bagged> {
  const all = await ids();
  await openAsset(page, url, all.gem);
  const before = await bagCount(page);
  const put = page.locator("section.asset aside.side button.put-in-bag");
  await put.click();
  await page.waitForFunction(() => (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === "1");
  const once = await bagCount(page);
  const storedOnce = await stored(page);
  await put.click();
  await page.waitForTimeout(100);
  const twice = await bagCount(page);
  // a second press takes it out; a third puts it back for the pages after.
  await put.click();
  await page.waitForFunction(() => (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === "1");
  await openAsset(page, url, all.pkg);
  const pkgBefore = await bagCount(page);
  await page.locator("section.asset .panel .heading").click();
  await page.keyboard.press("x");
  await page.waitForTimeout(200);
  const pkgAfterX = await bagCount(page);
  const pkgStored = await stored(page);
  await openAsset(page, url, all.gem);
  await page.locator("section.asset aside.side a.open-pack").click();
  await page.waitForFunction(() => location.pathname.startsWith("/p/"));
  return {
    gem: all.gem, before, once, stored: storedOnce, twice, pkgBefore, pkgAfterX, pkgStored,
    openPath: await page.evaluate(() => location.pathname),
  };
}

// the asset frames of figma's page 4 · screens, and the asset each shows.
const assetFrames: [string, string][] = [
  ["asset · image", "gem"],
  ["asset · audio", "wav"],
  ["asset · font", "font"],
  ["asset · model", "glb"],
  ["asset · other", "other"],
  ["asset · not indexed", "pkg"],
];

// fileOf is a frame's screenshot's file name: "burk / light / asset · not
// indexed" is burk-light-asset-not-indexed.png.
function fileOf(frame: string): string {
  return frame.replace(/ · | \/ /g, "-").replace(/ /g, "-") + ".png";
}

async function shotsScenario(browser: Browser): Promise<Shotted> {
  if (frames === undefined || frames === "") throw new Error("no frames folder given");
  const all = await ids();
  const out: Shot[] = [];
  for (const mode of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport, colorScheme: mode });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    watch(page, report.errors);
    await page.goto(url + "/");
    // figma's frames hold three in the bag.
    await page.evaluate((bag) => sessionStorage.setItem("burk.selection", JSON.stringify(bag)), [all.heart, all.chest, all.gem]);
    for (const [name, which] of assetFrames) {
      await openAsset(page, url, all[which]);
      await page.waitForFunction(() => (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === "3");
      if (which === "gem") await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("section.asset img")].every((i) => i.complete && i.naturalWidth > 0));
      if (which === "font") await page.waitForSelector("section.asset .viewer.font .font-sample");
      if (which === "wav") await page.waitForSelector("section.asset .viewer.audio .time");
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(100);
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

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { pack: packScenario, bag: bagScenario };

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  if (scenario === "shots") {
    report.result = await shotsScenario(browser);
  } else {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(5_000);
    watch(page, report.errors);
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
