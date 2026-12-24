// viewer3d_drive.ts: steers the asset page of the models of
// viewer3d_fixtures.ts in the chromium headless shell and prints one json
// report on stdout. viewer3d.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/viewer3d_drive.ts <url> <scenario>
//
// the page, as the scenarios read it:
//
//	section.asset .viewer.frame.model
//	  canvas             the webgl viewport
//	  button.play        only with clips: "play" or "pause", and a keycap
//	  .progress .played  only with clips: the scrubber, a click seeks there
//	  .time              only with clips: "1.0 s of 4.0 s"
//	  select             only with 2 clips or more: an option per clip name
//	section.asset .message   the error line
//
// scenarios: lazy, shown, orbit, broken, clips, single, step, leave.
import { chromium, type Page } from "playwright-core";
import { join } from "node:path";
import { idOf, keysOf, openAsset, viewport, watch } from "./asset_page";

const PACK = "assets/models3d";
const VIEWER = "section.asset .viewer.model";
const CANVAS = `${VIEWER} canvas`;
const BUNDLE = "/static/viewer3d.js";

// Picture is what a screenshot of the canvas holds.
export interface Picture {
  filled: number; // the share of pixels unlike the corner's
  red: number; // the share of pixels mostly red
}

export interface Lazy {
  before: number; // requests of the bundle after the search and non-3d pages
  after: number; // after a .glb is opened too
}

export interface Shown extends Picture {
  name: string;
  controls: number; // play buttons, scrubbers and clip selects in the viewer
  noPreview: number;
  keys: [string, string][];
  message: string;
}

export interface Orbited {
  name: string;
  dragged: boolean; // the picture changed with a drag
  wheeled: boolean; // and with the wheel
}

export interface Broken {
  name: string;
  message: string;
}

export interface Seek {
  played: number; // .played's share of .progress
  time: string;
}

export interface Clips {
  name: string;
  options: string[];
  keys: [string, string][];
  cap: string; // the play button's keycap
  walk: string; // .time with Walk selected
  idle: string; // .time with Idle selected
  paused: [string, string]; // .time twice, 400 ms apart, while the button says play
  clicked: string; // the button after a click on it while it said play
  advanced: boolean; // .time changed then
  spaced: [string, string]; // the button after space, then after space again
  early: Seek; // a click a tenth along the scrubber, Walk selected, paused
  late: Seek; // and at three quarters
  posed: boolean; // the picture differs between the two
}

export interface Single {
  play: number;
  select: number;
}

export interface Stepped {
  seen: string[]; // the names stepped through
  live: number[]; // webgl contexts not lost after each step
  canvases: number[]; // canvases in the viewer after each step
}

export interface Left {
  path: string;
  opened: number; // webgl contexts the page made
  live: number; // not lost after leaving
  canvases: number;
  frames: number; // requestAnimationFrame calls in the 500 ms after leaving
}

export interface Leaving {
  escape: Left;
  back: Left;
}

export interface Report {
  errors: string[];
  failure: string;
  result: unknown;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

const idFor = (name: string) => idOf(url, name.split(/[._]/)[0], PACK, name);

// open opens name's asset page.
async function open(page: Page, name: string): Promise<void> {
  await openAsset(page, url, await idFor(name));
}

async function picture(page: Page): Promise<Picture & { bytes: string }> {
  const bytes = (await page.locator(CANVAS).screenshot()).toString("base64");
  const seen = await page.evaluate(async (b64) => {
    const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([data], { type: "image/png" }));
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const px = ctx.getImageData(0, 0, image.width, image.height).data;
    let filled = 0;
    let red = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 30) filled++;
      if (px[i] > 60 && px[i] > 2 * px[i + 1] && px[i] > 2 * px[i + 2]) red++;
    }
    const all = px.length / 4;
    return { filled: filled / all, red: red / all };
  }, bytes);
  return { ...seen, bytes };
}

// drawn waits for the canvas to show something: a model loads after it.
async function drawn(page: Page, name: string): Promise<Picture & { bytes: string }> {
  await page.waitForSelector(CANVAS);
  let last = await picture(page);
  for (const end = Date.now() + 5_000; last.filled < 0.02 && Date.now() < end; ) {
    await page.waitForTimeout(100);
    last = await picture(page);
  }
  if (last.filled < 0.02) throw new Error(`${name}: the canvas stayed empty`);
  await page.screenshot({ path: join(process.env.BURK_E2E_SHOTS!, `${name}.png`) });
  return last;
}

// changed waits for the canvas to differ from before.
async function changed(page: Page, before: string): Promise<boolean> {
  for (const end = Date.now() + 2_000; Date.now() < end; await page.waitForTimeout(100)) {
    if ((await picture(page)).bytes !== before) return true;
  }
  return false;
}

async function lazy(page: Page): Promise<Lazy> {
  let asked = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === BUNDLE) asked++;
  });
  await page.goto(`${url}/?q=door`);
  await page.waitForSelector(".tile[data-id]");
  for (const [words, pack, path, wait] of [
    ["door_open", "assets/kenney.zip", "Sprites/door_open.png", ".viewer.image img"],
    ["footstep", "assets/kenney.zip", "Audio/footstep_grass.wav", ".viewer.audio button.play"],
    ["blocky", "assets/kenney.zip", "Fonts/blocky.ttf", ".viewer.font .font-sample"],
    ["plain", PACK, "plain.obj", ".viewer.none .no-preview"],
  ]) {
    await openAsset(page, url, await idOf(url, words, pack, path));
    await page.waitForSelector(`section.asset ${wait}`);
    await page.waitForLoadState("networkidle");
  }
  const before = asked;
  await open(page, "static.glb");
  await drawn(page, "static.glb");
  return { before, after: asked };
}

async function shown(page: Page): Promise<Shown[]> {
  const out: Shown[] = [];
  for (const name of ["static.glb", "static.fbx", "textured.glb"]) {
    await open(page, name);
    const { filled, red } = await drawn(page, name);
    // a clip would be known by now: the model is on screen.
    await page.waitForTimeout(200);
    out.push({
      name,
      filled,
      red,
      controls: await page.locator(`${VIEWER} button.play, ${VIEWER} .progress, ${VIEWER} select`).count(),
      noPreview: await page.locator("section.asset .no-preview").count(),
      keys: await keysOf(page),
      message: (await page.locator("section.asset .message").textContent()) ?? "",
    });
  }
  return out;
}

async function orbit(page: Page): Promise<Orbited[]> {
  const out: Orbited[] = [];
  for (const name of ["static.glb", "static.fbx"]) {
    await open(page, name);
    const first = await drawn(page, name);
    const at = (await page.locator(CANVAS).boundingBox())!;
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 160, y + 60, { steps: 8 });
    await page.mouse.up();
    const dragged = await changed(page, first.bytes);
    // damping may still be turning the camera.
    await page.waitForTimeout(600);
    const still = await picture(page);
    await page.mouse.wheel(0, 400);
    out.push({ name, dragged, wheeled: await changed(page, still.bytes) });
  }
  return out;
}

async function broken(page: Page): Promise<Broken[]> {
  const out: Broken[] = [];
  for (const name of ["broken.glb", "broken.fbx"]) {
    await open(page, name);
    await page.waitForFunction(() => (document.querySelector("section.asset .message")?.textContent ?? "").trim() !== "");
    await page.waitForTimeout(200);
    out.push({ name, message: ((await page.locator("section.asset .message").textContent()) ?? "").trim() });
  }
  return out;
}

const text = async (page: Page, selector: string) => ((await page.locator(selector).textContent()) ?? "").trim();
const button = async (page: Page) => (await text(page, `${VIEWER} button.play`)).startsWith("pause") ? "pause" : "play";
const time = (page: Page) => text(page, `${VIEWER} .time`);

async function seek(page: Page, share: number): Promise<Seek> {
  const bar = page.locator(`${VIEWER} .progress`);
  const at = (await bar.boundingBox())!;
  await bar.click({ position: { x: at.width * share, y: at.height / 2 } });
  await page.waitForTimeout(200);
  const played = (await page.locator(`${VIEWER} .progress .played`).boundingBox())?.width ?? 0;
  return { played: played / at.width, time: await time(page) };
}

async function clipsOf(page: Page, name: string): Promise<Clips> {
  await open(page, name);
  await drawn(page, name);
  await page.waitForSelector(`${VIEWER} select`);
  const options = (await page.locator(`${VIEWER} select option`).allTextContents()).map((o) => o.trim());
  const keys = await keysOf(page);
  const cap = await text(page, `${VIEWER} button.play .keycap`);
  const select = async (label: string, length: string) => {
    await page.selectOption(`${VIEWER} select`, { label });
    await page.waitForFunction(([s, l]) => (document.querySelector(s)?.textContent ?? "").endsWith(`of ${l}`), [`${VIEWER} .time`, length]);
    return time(page);
  };
  const walk = await select("Walk", "4.0 s");
  const idle = await select("Idle", "2.0 s");
  await select("Walk", "4.0 s");
  const play = page.locator(`${VIEWER} button.play`);
  if ((await button(page)) === "pause") await play.click();
  await page.waitForTimeout(100);
  const held = await time(page);
  await page.waitForTimeout(400);
  const paused: [string, string] = [held, await time(page)];
  await play.click();
  const clicked = await button(page);
  await page.waitForTimeout(400);
  const advanced = (await time(page)) !== paused[1];
  await page.keyboard.press("Space");
  const first = await button(page);
  await page.keyboard.press("Space");
  const spaced: [string, string] = [first, await button(page)];
  if ((await button(page)) === "pause") await page.keyboard.press("Space");
  const early = await seek(page, 0.1);
  const before = await picture(page);
  const late = await seek(page, 0.75);
  const posed = await changed(page, before.bytes);
  return { name, options, keys, cap, walk, idle, paused, clicked, advanced, spaced, early, late, posed };
}

async function clips(page: Page): Promise<Clips[]> {
  return [await clipsOf(page, "clips.glb"), await clipsOf(page, "clips.fbx")];
}

async function single(page: Page): Promise<Single> {
  await open(page, "single.glb");
  await drawn(page, "single.glb");
  await page.waitForSelector(`${VIEWER} button.play`);
  return {
    play: await page.locator(`${VIEWER} button.play`).count(),
    select: await page.locator(`${VIEWER} select`).count(),
  };
}

// spy keeps every webgl context the page makes, as window.burkGL, and
// counts its animation frames, as window.burkFrames.
async function spy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const made: WebGLRenderingContext[] = [];
    Reflect.set(window, "burkGL", made);
    Reflect.set(window, "burkFrames", 0);
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      const context = get.call(this, type, options);
      if (type.startsWith("webgl") && context !== null && !made.includes(context as WebGLRenderingContext)) made.push(context as WebGLRenderingContext);
      return context;
    } as typeof get;
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) => {
      Reflect.set(window, "burkFrames", (Reflect.get(window, "burkFrames") as number) + 1);
      return frame(run);
    };
  });
}

const contexts = (page: Page) =>
  page.evaluate(() => {
    const made = Reflect.get(window, "burkGL") as WebGLRenderingContext[];
    return { opened: made.length, live: made.filter((c) => !c.isContextLost()).length };
  });

// fromGrid opens name from the grid of /?q=words, so the page steps and
// goes back.
async function fromGrid(page: Page, words: string, name: string): Promise<void> {
  const id = await idFor(name);
  await page.goto(`${url}/?q=${words}`);
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${id}"]`);
}

async function step(page: Page): Promise<Stepped> {
  await spy(page);
  await fromGrid(page, "step", "step_1.glb");
  await drawn(page, "step_1.glb");
  const out: Stepped = { seen: [], live: [], canvases: [] };
  const heading = "section.asset .panel .heading h2";
  const trip = ["ArrowRight", "ArrowLeft", "ArrowLeft", "ArrowRight"];
  for (const key of [...trip, ...trip, ...trip]) {
    const was = await text(page, heading);
    await page.keyboard.press(key);
    await page.waitForFunction((w) => document.querySelector("section.asset .panel .heading h2")?.textContent?.trim() !== w, was);
    const name = await text(page, heading);
    await drawn(page, name);
    out.seen.push(name);
    out.live.push((await contexts(page)).live);
    out.canvases.push(await page.locator(CANVAS).count());
  }
  return out;
}

async function left(page: Page): Promise<Left> {
  await page.waitForFunction(() => location.pathname === "/" && document.querySelector("section.asset") === null);
  // a frame already asked for may still run.
  await page.waitForTimeout(200);
  const frames = () => page.evaluate(() => Reflect.get(window, "burkFrames") as number);
  const from = await frames();
  await page.waitForTimeout(500);
  return {
    path: await page.evaluate(() => location.pathname),
    ...(await contexts(page)),
    canvases: await page.locator("main canvas").count(),
    frames: (await frames()) - from,
  };
}

async function leave(page: Page): Promise<Leaving> {
  await spy(page);
  await fromGrid(page, "clips", "clips.glb");
  await drawn(page, "clips.glb");
  await page.keyboard.press("Escape");
  const escape = await left(page);
  await fromGrid(page, "clips", "clips.fbx");
  await drawn(page, "clips.fbx");
  await page.goBack();
  return { escape, back: await left(page) };
}

const scenarios: Record<string, (page: Page) => Promise<unknown>> = { lazy, shown, orbit, broken, clips, single, step, leave };

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  // a corrupt model may be logged; only an uncaught error is wrong there.
  watch(page, report.errors, scenario === "broken" ? /./ : null);
  const run = scenarios[scenario];
  if (run === undefined) throw new Error(`no scenario ${scenario}: want one of ${Object.keys(scenarios).join(", ")}`);
  report.result = await run(page);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
