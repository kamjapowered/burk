// viewer3d_drive.ts: steers the asset page of the models of
// viewer3d_fixtures.ts in the chromium headless shell and prints one json
// report on stdout. viewer3d.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/viewer3d_drive.ts <url> <scenario>
//
// the page, as the scenarios read it:
//
//	section.asset .viewer.model canvas   the webgl viewport
//	section.asset button.play            only with clips, under the viewer: named
//	                                     "play", or "pause" while playing
//	section.asset button[aria-label=clip]  only with clips: an option per clip
//	[role="alert"]               the error line
//
// scenarios: lazy, shown, orbit, broken, clips, bones, placeholder, single, leave, loading.
import { chromium, type Page } from "playwright-core";
import { join } from "node:path";
import { idOf, openAsset, viewport, watch } from "./asset_page";

const PACK = "assets/models3d";
const VIEWER = "section.asset .viewer.model";
const CANVAS = `${VIEWER} canvas`;
const SIDEBAR = "aside.side .viewer.model canvas";
const CLIP = 'section.asset button[aria-label="clip"]';
const PLAY = "section.asset button.play";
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
  controls: number; // play buttons and clip selects
  noPreview: number;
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

export interface Clips {
  name: string;
  options: string[];
  held: boolean; // the picture stood still while the button said play
  advanced: boolean; // and moved once it was clicked
  clicked: string; // the button's name after that click
  switched: boolean; // choosing the other clip while paused changed the picture
}

export interface Single {
  play: number;
  select: number;
}

export interface Left {
  path: string;
  opened: number; // webgl contexts the page made
  live: number; // not lost after leaving
  canvases: number;
  frames: number; // requestAnimationFrame calls in the 500 ms after leaving
}

export interface Leaving {
  packs: Left;
}

// Waiting is a preview while its /raw is held back, and at the moment its
// stand-in goes.
export interface Waiting {
  view: "page" | "sidebar";
  theme: string;
  cached: boolean;
  poster: boolean; // the thumbnail is on screen
  broken: number; // images in the stage that are shown with nothing in them
  loading: boolean;
  busy: string | null;
  drawn: number; // the share of the canvas filled as the loading word went
  left: number; // posters and loading words after
  resized: number; // times the canvas was resized, and so cleared, after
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

async function picture(page: Page, canvas = CANVAS): Promise<Picture & { bytes: string }> {
  const bytes = (await page.locator(canvas).screenshot()).toString("base64");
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

// drawn waits for the canvas to show something: a model loads after it. its
// screenshot is named for the model, and for view when it has several.
async function drawn(page: Page, name: string, view = "", canvas = CANVAS): Promise<Picture & { bytes: string }> {
  await page.waitForSelector(canvas);
  let last = await picture(page, canvas);
  for (const end = Date.now() + 5_000; last.filled < 0.02 && Date.now() < end; ) {
    await page.waitForTimeout(100);
    last = await picture(page, canvas);
  }
  if (last.filled < 0.02) throw new Error(`${name}: the canvas stayed empty`);
  await page.screenshot({ path: join(process.env.BURK_E2E_SHOTS!, `${name}${view === "" ? "" : `-${view}`}.png`) });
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
    ["footstep", "assets/kenney.zip", "Audio/footstep_grass.wav", ".viewer.audio"],
    ["blocky", "assets/kenney.zip", "Fonts/blocky.ttf", ".viewer.font .font-sample"],
    ["pickup_sfx", "assets/pickup.zip", "Audio/pickup_sfx.flp", ".viewer.none .no-preview"],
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
  for (const name of ["static.glb", "static.fbx", "static.obj", "textured.glb"]) {
    await open(page, name);
    const { filled, red } = await drawn(page, name);
    // a clip would be known by now: the model is on screen.
    await page.waitForTimeout(200);
    out.push({
      name,
      filled,
      red,
      controls: await page.locator(`section.asset button.play, ${CLIP}`).count(),
      noPreview: await page.locator("section.asset .no-preview").count(),
      message: (await page.locator('[role="alert"]').first().allTextContents())[0] ?? "",
    });
  }
  return out;
}

async function orbit(page: Page): Promise<Orbited[]> {
  const out: Orbited[] = [];
  for (const name of ["static.glb", "static.fbx", "static.obj"]) {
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
  for (const name of ["broken.glb", "broken.fbx", "broken.obj"]) {
    await open(page, name);
    const alert = page.locator('[role="alert"]').filter({ hasText: name }).filter({ hasText: "did not load" });
    await alert.waitFor();
    out.push({ name, message: ((await alert.locator("span").textContent()) ?? "").trim() });
    await alert.locator("button").click();
  }
  return out;
}

const button = async (page: Page) =>
  (await page.getByRole("button", { name: "pause", exact: true }).count()) > 0 ? "pause" : "play";

async function clipsOf(page: Page, name: string): Promise<Clips> {
  await open(page, name);
  await drawn(page, name);
  await page.waitForSelector(CLIP);
  await page.locator(CLIP).click();
  const options = (await page.getByRole("option").allTextContents()).map((o) => o.trim());
  await page.getByRole("option", { name: "Walk", exact: true }).click();
  if ((await button(page)) === "pause") await page.locator(PLAY).click();
  await page.waitForTimeout(200);
  const first = await picture(page);
  await page.waitForTimeout(400);
  const held = (await picture(page)).bytes === first.bytes;
  await page.locator(PLAY).click();
  const clicked = await button(page);
  const advanced = await changed(page, first.bytes);
  await page.locator(PLAY).click();
  await page.waitForTimeout(200);
  const walk = await picture(page);
  await page.locator(CLIP).click();
  await page.getByRole("option", { name: "Idle", exact: true }).click();
  return { name, options, held, advanced, clicked, switched: await changed(page, walk.bytes) };
}

async function clips(page: Page): Promise<Clips[]> {
  return [await clipsOf(page, "clips.glb"), await clipsOf(page, "clips.fbx")];
}

// Bones is what a model of clips and no mesh shows, on both themes.
export interface Bones extends Clips {
  themes: (Picture & { theme: string; sidebar: Picture })[];
}

async function bonesOf(page: Page, name: string): Promise<Bones> {
  const played = await clipsOf(page, name);
  const themes: Bones["themes"] = [];
  for (const theme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await open(page, name);
    const { filled, red } = await drawn(page, name, theme);
    await page.goto(`${url}/?q=${name.split(".")[0]}`);
    await page.locator(`.tile[data-id="${await idFor(name)}"]`).click();
    const side = await drawn(page, name, `${theme}-sidebar`, SIDEBAR);
    themes.push({ theme, filled, red, sidebar: { filled: side.filled, red: side.red } });
  }
  return { ...played, themes };
}

async function bones(page: Page): Promise<Bones[]> {
  return [await bonesOf(page, "bones.glb"), await bonesOf(page, "bones.fbx"), await bonesOf(page, "nodes.glb")];
}

// Placeholder is a model of clips, bones and a placeholder mesh, and the
// share of the canvas the same bones fill without one.
export interface Placeholder extends Picture {
  bones: number;
  held: boolean; // the first clip stood still while paused
  advanced: boolean; // and moved once played again
  clips: Clips;
}

async function placeholder(page: Page): Promise<Placeholder> {
  await open(page, "bones.fbx");
  const { filled: bones } = await drawn(page, "bones.fbx", "plain");
  await open(page, "speck.fbx");
  const { filled, red } = await drawn(page, "speck.fbx");
  await page.locator(PLAY).click();
  await page.waitForTimeout(200);
  const first = await picture(page);
  await page.waitForTimeout(400);
  const held = (await picture(page)).bytes === first.bytes;
  await page.locator(PLAY).click();
  const advanced = await changed(page, first.bytes);
  return { filled, red, bones, held, advanced, clips: await clipsOf(page, "speck.fbx") };
}

async function single(page: Page): Promise<Single> {
  await open(page, "single.glb");
  await drawn(page, "single.glb");
  await page.waitForSelector(PLAY);
  return {
    play: await page.locator(PLAY).count(),
    select: await page.locator(CLIP).count(),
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

// fromGrid expands name from the grid of /?q=words.
async function fromGrid(page: Page, words: string, name: string): Promise<void> {
  const id = await idFor(name);
  await page.goto(`${url}/?q=${words}`);
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.getByRole("button", { name: "expand", exact: true }).click();
  await page.waitForSelector(`section.asset[data-id="${id}"]`);
}

async function left(page: Page): Promise<Left> {
  await page.waitForFunction(() => location.pathname === "/packs" && document.querySelector("section.asset") === null);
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
  await page.getByRole("link", { name: "packs", exact: true }).click();
  return { packs: await left(page) };
}

// thumbnail keeps viewer3d.js's own thumbnail of name, over the test's pixel.
async function thumbnail(page: Page, id: string): Promise<void> {
  await page.goto(url);
  await page.evaluate(async ([id, bundle]) => {
    const { snapshot } = await import(bundle!);
    const blob: Blob = await snapshot(await (await fetch(`/raw/${id}`)).arrayBuffer(), "glb");
    const png = btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    await fetch(`/api/thumbs/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ png }) });
  }, [id, BUNDLE]);
}

// watchSwap records, as window.burkDrawn, how much of the canvas is filled
// in the very task that takes the loading word away, and counts, as
// window.burkResized, the canvas sizes set from then on.
async function watchSwap(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let waiting = false;
    new MutationObserver(() => {
      const word = document.querySelector(".model-loading");
      if (word !== null) waiting = true;
      const canvas = document.querySelector<HTMLCanvasElement>(".viewer.model canvas");
      if (word !== null || !waiting || canvas === null) return;
      waiting = false;
      const copy = document.createElement("canvas");
      [copy.width, copy.height] = [canvas.width, canvas.height];
      const ctx = copy.getContext("2d")!;
      ctx.drawImage(canvas, 0, 0);
      const px = ctx.getImageData(0, 0, copy.width, copy.height).data;
      let filled = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i]! > 0) filled++;
      Reflect.set(window, "burkDrawn", filled / (px.length / 4));
      Reflect.set(window, "burkResized", 0);
      new MutationObserver((sets) => {
        Reflect.set(window, "burkResized", (Reflect.get(window, "burkResized") as number) + sets.length);
      }).observe(canvas, { attributeFilter: ["width", "height"] });
    }).observe(document, { childList: true, subtree: true });
  });
}

async function waitingOn(page: Page, view: Waiting["view"], theme: "dark" | "light", cached: boolean): Promise<Waiting> {
  const name = "static.glb";
  const id = await idFor(name);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/raw/${id}`, async (route) => {
    await held;
    await route.continue();
  });
  if (!cached) await page.route(`**/thumb/${id}`, (route) => route.fulfill({ status: 404 }));
  await page.emulateMedia({ colorScheme: theme });
  const stage = view === "page" ? `${VIEWER} .stage` : "aside.side .viewer.model .stage";
  if (view === "page") await open(page, name);
  else {
    await page.goto(`${url}/?q=static`);
    await page.locator(`.tile[data-id="${id}"]`).click();
  }
  await page.waitForSelector(`${stage} .model-loading`);
  if (cached) await page.waitForSelector(`${stage} .model-poster:not([hidden])`);
  else await page.waitForSelector(`${stage} .model-poster`, { state: "detached" });
  await page.screenshot({ path: join(process.env.BURK_E2E_SHOTS!, `loading-${view}-${theme}-${cached ? "cached" : "uncached"}.png`) });
  const before = {
    poster: await page.locator(`${stage} .model-poster`).isVisible(),
    broken: await page.locator(`${stage} img:visible`).evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).naturalWidth === 0).length),
    loading: await page.locator(`${stage} .model-loading`).isVisible(),
    busy: await page.locator(stage).getAttribute("aria-busy"),
  };
  release();
  await page.waitForSelector(`${stage} .model-loading`, { state: "detached" });
  const drawnShare = await page.evaluate(() => (Reflect.get(window, "burkDrawn") as number | undefined) ?? 0);
  // the size observer's first notice comes with the next frames.
  await page.waitForTimeout(200);
  const resized = await page.evaluate(() => Reflect.get(window, "burkResized") as number);
  const left = await page.locator(`${stage} :is(.model-poster, .model-loading)`).count();
  await page.unrouteAll();
  return { view, theme, cached, ...before, drawn: drawnShare, left, resized };
}

async function loading(page: Page): Promise<Waiting[]> {
  await thumbnail(page, await idFor("static.glb"));
  await watchSwap(page);
  const out: Waiting[] = [];
  for (const view of ["page", "sidebar"] as const) {
    for (const theme of ["dark", "light"] as const) {
      for (const cached of [true, false]) out.push(await waitingOn(page, view, theme, cached));
    }
  }
  return out;
}

const scenarios: Record<string, (page: Page) => Promise<unknown>> = { lazy, shown, orbit, broken, clips, bones, placeholder, single, leave, loading };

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
