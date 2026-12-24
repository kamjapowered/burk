// foundations_drive.ts: measures style.css's foundations (decisions/0013)
// in the chromium headless shell through playwright-core, locked by bun.lock (decisions/0028), through one scenario, and prints one json report
// on stdout. foundations.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/foundations_drive.ts <url> <scenario>
//
// the frames and the text styles are drawn on a page of this script's own,
// routed at <url>/__foundations so the browser never asks burk for it: it
// links burk's /style.css and sets each box's place and size, nothing of
// its look:
//
//	div.frame                  a panel
//	button.frame.pressable     a button, measured at rest and held down
//	div.frame.selected         the one thing the keys act on
//	div.frame.tab-on           the active tab
//	.t[data-style=<name>]      a line set in font: var(--<name>)
//
// a frame is measured from a screenshot, in device pixels: each pixel is
// the token it shows (bg, edge, accent) or other, and a line of pixels is
// its runs of one token.
//
// scenarios:
//
//	frames-1x   the four frames, dark, at device scale 1
//	frames-2x   the same at device scale 2
//	tokens      the 11 tokens as computed, dark and light
//	type        the six text styles as computed, and the two fonts loaded
//	page        burk's own page /, under its csp: the fonts it loads
import { chromium, type Browser, type Page } from "playwright-core";
import { thumbMiss } from "./asset_page";
import { join } from "node:path";

// Run is a run of pixels showing one thing: bg, edge, accent or other.
export type Run = [string, number];

// Measured is one frame's pixels, in device pixels, inside the box of every
// pixel not bg around it (its bounds).
export interface Measured {
  width: number; // the bounds, in device pixels
  height: number;
  midColumn: Run[]; // top to bottom through the middle, bounds only
  midRow: Run[]; // left to right through the middle
  leftColumn: Run[]; // the bounds' first column, top to bottom
  topRow: Run[]; // the bounds' first row, left to right
  bottomRow: Run[]; // the bounds' last row
  corners: Record<"tl" | "tr" | "bl" | "br", string>; // the 2×2 css px block at each corner: one thing or "mixed"
  inner: Record<"tl" | "tr" | "bl" | "br", string>; // the 2×2 css px block one block in from each corner, diagonally
}

export interface Framed {
  scale: number;
  frame: Measured;
  pressable: Measured;
  pressed: Measured; // the pressable while the mouse is held down on it
  selected: Measured;
  tabOn: Measured;
}

export interface Tokened {
  dark: Record<string, string>; // each token's computed value, prefers-color-scheme dark
  light: Record<string, string>;
  spaces: Record<string, string>; // --space-s, -m, -l as computed
}

// Styled is one text style as an element set in it computes.
export interface Styled {
  family: string;
  size: string;
  weight: string;
  lineHeight: string;
  rendered: boolean; // document.fonts.check of its weight, size and first family, after the fonts loaded
}

export interface Typed {
  styles: Record<string, Styled>;
}

// FontLoad is a font file the page fetched.
export interface FontLoad {
  path: string;
  status: number;
  contentType: string;
}

export interface Paged {
  pixelify: number; // FontFaces document.fonts.load found for 500 16px "Pixelify Sans"
  karla: number; // and for 400 13px "Karla"
  fonts: FontLoad[]; // every /fonts/ response
  background: string; // body's computed background-color, dark
}

export interface Report {
  result: Framed | Tokened | Typed | Paged | null;
  errors: string[];
  failure: string;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { result: null, errors: [], failure: "" };
const shots = process.env.BURK_E2E_SHOTS ?? "";

const tokenNames = ["bg", "surface", "tile", "check", "edge", "ink", "muted", "accent", "on-accent", "new", "there"];
const styleNames = ["display", "title", "ui", "ui-small", "body", "small"];

// fixture is the page the frames and text styles are drawn on: the boxes
// at whole css pixels, 24 px apart, on --bg.
const fixture = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>foundations</title>
<link rel="stylesheet" href="/style.css">
<style>
  html, body { margin: 0; padding: 0; height: auto; overflow: visible; display: block; background: var(--bg); }
  .box { position: absolute; box-sizing: border-box; width: 120px; height: 44px; margin: 0; padding: 0; }
  #frame { left: 24px; top: 24px; }
  #pressable { left: 24px; top: 96px; }
  #selected { left: 24px; top: 168px; }
  #tab-on { left: 24px; top: 240px; width: 92px; }
  .t { position: absolute; left: 200px; white-space: nowrap; }
  .t[data-style="display"] { top: 24px; font: var(--display); }
  .t[data-style="title"] { top: 64px; font: var(--title); }
  .t[data-style="ui"] { top: 104px; font: var(--ui); }
  .t[data-style="ui-small"] { top: 144px; font: var(--ui-small); }
  .t[data-style="body"] { top: 184px; font: var(--body); }
  .t[data-style="small"] { top: 224px; font: var(--small); }
</style></head>
<body>
  <div id="frame" class="box frame"></div>
  <button id="pressable" class="box frame pressable" type="button"></button>
  <div id="selected" class="box frame selected"></div>
  <div id="tab-on" class="box frame tab-on"></div>
  <div class="t" data-style="display">burk 28 found</div>
  <div class="t" data-style="title">28 found</div>
  <div class="t" data-style="ui">put in bag</div>
  <div class="t" data-style="ui-small">ALREADY THERE</div>
  <div class="t" data-style="body">Tiles/Colored/gem_blue.png</div>
  <div class="t" data-style="small">pickup_gem_blue.png</div>
</body></html>`;

// openFixture opens the fixture in a new page of browser at scale, dark
// unless light.
async function openFixture(browser: Browser, scale: number, colorScheme: "dark" | "light"): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: scale, colorScheme });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5_000);
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !thumbMiss(m)) report.errors.push(`console: ${m.text()}`);
  });
  await page.route(`${url}/__foundations`, (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: fixture }));
  await page.goto(`${url}/__foundations`);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

// rgbOf is a computed #rrggbb or rgb() colour as its three channels.
function rgbOf(c: string): [number, number, number] {
  const s = c.trim().toLowerCase();
  const hex = s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/);
  if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)];
  const fn = s.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  if (fn) return [Number(fn[1]), Number(fn[2]), Number(fn[3])];
  throw new Error(`not a colour: ${JSON.stringify(c)}`);
}

// Pixels is an rgba image.
interface Pixels {
  width: number;
  height: number;
  data: number[];
}

// decode turns a png into its pixels, drawn on a canvas of a blank page.
async function decode(browser: Browser, png: Buffer): Promise<Pixels> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async (b64) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
      const canvas = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = canvas.getContext("2d", { colorSpace: "srgb" });
      if (ctx === null) throw new Error("no 2d canvas");
      ctx.drawImage(bmp, 0, 0);
      return { width: bmp.width, height: bmp.height, data: Array.from(ctx.getImageData(0, 0, bmp.width, bmp.height).data) };
    }, png.toString("base64"));
  } finally {
    await page.close();
  }
}

// measure screenshots the element at selector with 12 css px around it and
// reads its pixels as palette's tokens.
async function measure(browser: Browser, page: Page, selector: string, scale: number, name: string): Promise<Measured> {
  const palette: Record<string, [number, number, number]> = {};
  for (const t of ["bg", "edge", "accent"]) {
    const value = await page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(`--${n}`), t);
    if (value.trim() === "") throw new Error(`--${t} is not defined: style.css has no such token`);
    palette[t] = rgbOf(value);
  }
  const box = await page.locator(selector).boundingBox();
  if (box === null) throw new Error(`${selector}: not drawn`);
  const pad = 12;
  const clip = { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
  const png = await page.screenshot({ clip, animations: "disabled", caret: "hide" });
  if (shots !== "") await Bun.write(join(shots, `${name}.png`), png);
  const img = await decode(browser, png);
  const at = (x: number, y: number): string => {
    const i = (y * img.width + x) * 4;
    const px = [img.data[i], img.data[i + 1], img.data[i + 2]];
    for (const [t, c] of Object.entries(palette)) {
      if (px.every((v, k) => Math.abs(v - c[k]) <= 2)) return t;
    }
    return "other";
  };
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (at(x, y) !== "bg") {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) throw new Error(`${selector}: nothing but --bg drawn`);
  const runs = (points: [number, number][]): Run[] => {
    const out: Run[] = [];
    for (const [x, y] of points) {
      const t = at(x, y);
      if (out.length > 0 && out[out.length - 1][0] === t) out[out.length - 1][1]++;
      else out.push([t, 1]);
    }
    return out;
  };
  const line = (from: number, to: number, fn: (i: number) => [number, number]): [number, number][] =>
    Array.from({ length: to - from + 1 }, (_, i) => fn(from + i));
  const midX = Math.floor((x0 + x1) / 2), midY = Math.floor((y0 + y1) / 2);
  const block = (bx: number, by: number): string => {
    const seen = new Set<string>();
    for (let y = by; y < by + 2 * scale; y++) for (let x = bx; x < bx + 2 * scale; x++) seen.add(at(x, y));
    return seen.size === 1 ? [...seen][0] : "mixed";
  };
  const b = 2 * scale; // a block: one design pixel, 2 css px
  return {
    width: x1 - x0 + 1,
    height: y1 - y0 + 1,
    midColumn: runs(line(y0, y1, (y) => [midX, y])),
    midRow: runs(line(x0, x1, (x) => [x, midY])),
    leftColumn: runs(line(y0, y1, (y) => [x0, y])),
    topRow: runs(line(x0, x1, (x) => [x, y0])),
    bottomRow: runs(line(x0, x1, (x) => [x, y1])),
    corners: { tl: block(x0, y0), tr: block(x1 - b + 1, y0), bl: block(x0, y1 - b + 1), br: block(x1 - b + 1, y1 - b + 1) },
    inner: {
      tl: block(x0 + b, y0 + b), tr: block(x1 - 2 * b + 1, y0 + b),
      bl: block(x0 + b, y1 - 2 * b + 1), br: block(x1 - 2 * b + 1, y1 - 2 * b + 1),
    },
  };
}

async function frames(browser: Browser, scale: number): Promise<Framed> {
  const page = await openFixture(browser, scale, "dark");
  const m = (sel: string, name: string) => measure(browser, page, sel, scale, `${name}-${scale}x`);
  const frame = await m("#frame", "frame");
  const pressable = await m("#pressable", "pressable");
  const selected = await m("#selected", "selected");
  const tabOn = await m("#tab-on", "tab-on");
  const box = await page.locator("#pressable").boundingBox();
  if (box === null) throw new Error("#pressable: not drawn");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const active = await page.evaluate(() => document.querySelector("#pressable")?.matches(":active") ?? false);
  if (!active) throw new Error("#pressable: not :active with the mouse held down on it");
  const pressed = await m("#pressable", "pressed");
  await page.mouse.up();
  return { scale, frame, pressable, pressed, selected, tabOn };
}

async function tokens(browser: Browser): Promise<Tokened> {
  const read = async (scheme: "dark" | "light") => {
    const page = await openFixture(browser, 1, scheme);
    const values = await page.evaluate((names) => {
      const s = getComputedStyle(document.documentElement);
      return Object.fromEntries(names.map((n) => [n, s.getPropertyValue(`--${n}`).trim().toLowerCase()]));
    }, tokenNames);
    const spaces = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return Object.fromEntries(["s", "m", "l"].map((n) => [`--space-${n}`, s.getPropertyValue(`--space-${n}`).trim()]));
    });
    return { values, spaces };
  };
  const dark = await read("dark");
  const light = await read("light");
  return { dark: dark.values, light: light.values, spaces: dark.spaces };
}

async function typed(browser: Browser): Promise<Typed> {
  const page = await openFixture(browser, 1, "dark");
  const styles = await page.evaluate(async (names) => {
    await document.fonts.ready;
    const out: Record<string, { family: string; size: string; weight: string; lineHeight: string; rendered: boolean }> = {};
    for (const n of names) {
      const el = document.querySelector(`.t[data-style="${n}"]`);
      if (el === null) throw new Error(`no .t[data-style=${n}]`);
      const s = getComputedStyle(el);
      const first = s.fontFamily.split(",")[0].trim();
      await document.fonts.load(`${s.fontWeight} ${s.fontSize} ${first}`);
      out[n] = {
        family: s.fontFamily,
        size: s.fontSize,
        weight: s.fontWeight,
        lineHeight: s.lineHeight,
        rendered: first !== "" && document.fonts.check(`${s.fontWeight} ${s.fontSize} ${first}`) &&
          [...document.fonts].some((f) => f.status === "loaded" && f.family.replace(/["']/g, "") === first.replace(/["']/g, "")),
      };
    }
    return out;
  }, styleNames);
  if (shots !== "") await page.screenshot({ path: join(shots, "type.png") });
  return { styles };
}

async function paged(browser: Browser): Promise<Paged> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  page.setDefaultTimeout(5_000);
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !thumbMiss(m)) report.errors.push(`console: ${m.text()}`);
  });
  const fonts: FontLoad[] = [];
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/fonts/")) fonts.push({ path, status: r.status(), contentType: r.headers()["content-type"] ?? "" });
  });
  await page.goto(url + "/");
  const counts = await page.evaluate(async () => {
    const pixelify = await document.fonts.load('500 16px "Pixelify Sans"');
    const karla = await document.fonts.load('400 13px "Karla"');
    return { pixelify: pixelify.length, karla: karla.length };
  });
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  if (shots !== "") await page.screenshot({ path: join(shots, "page.png") });
  return { ...counts, fonts, background };
}

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  switch (scenario) {
    case "frames-1x": report.result = await frames(browser, 1); break;
    case "frames-2x": report.result = await frames(browser, 2); break;
    case "tokens": report.result = await tokens(browser); break;
    case "type": report.result = await typed(browser); break;
    case "page": report.result = await paged(browser); break;
    default: throw new Error(`no scenario ${scenario}: want frames-1x, frames-2x, tokens, type or page`);
  }
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
