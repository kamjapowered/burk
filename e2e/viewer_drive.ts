// viewer_drive.ts: steers the asset page's main panel (decisions/0013,
// docs/design.md: the viewer per kind and the error line) in the chromium
// headless shell through playwright-core, pinned in the import
// (decisions/0009), through one scenario, at the figma frames' size, and
// prints one json report on stdout. viewer.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/viewer_drive.ts <url> <scenario>
//
// the page is asset_page.ts's; the viewers, as the scenarios read them:
//
//	.viewer.image    an <img> of /raw/<id>, on the checkerboard
//	.viewer.audio    button.play.button.frame.pressable ("play", "pause"
//	                 while playing; a keycap "space"), .progress.frame (a
//	                 click seeks to where it lands) holding .played (its
//	                 width the part played), .time ("<played> of <length>"),
//	                 and an <audio> of /raw/<id> without controls
//	.viewer.font     a label.field "sample" holding input.sample-input,
//	                 then three .font-sample lines in the font: the sample,
//	                 the capitals, the small letters and digits
//	.viewer.none     .no-preview "no preview" and .ext: the extension, and
//	                 "· not indexed" for an archive
//
// scenarios, on gen's root:
//
//	image   pickup.zip's Sprites/pickup_gem_blue.png (11×9)
//	audio   kenney.zip's Audio/theme_long.wav (10 min): play, pause, a click
//	        at the progress's middle, then space (gen's ogg is a header only,
//	        which chromium will not play)
//	font    pickup.zip's Fonts/pickup_pixel.ttf (family Pickup)
//	none    pickup.zip's Models/pickup_crate.glb, Audio/pickup_sfx.flp and
//	        pickup_extra.unitypackage
//	error   grid.zip's Cells/cell_09500.ttf (bytes that are no font), then
//	        an id no asset has
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { boxOf, idOf, openAsset, textOf, tokens, viewport, watch, type Box, type Tokens } from "./asset_page";

// Headed is the main panel's heading, error line and viewer.
export interface Headed {
  name: string; // .heading h2
  scale: string; // .heading .scale, "" without one
  heading: Box; // .panel .heading
  panel: Box;
  viewer: Box;
  viewerKind: string; // the viewer's class among image, audio, font, none
  viewerFrame: boolean;
  message: Box;
  messages: number; // .message elements in section.asset
  messageText: string;
  messageColor: string;
}

export interface Imaged {
  tokens: Tokens;
  head: Headed;
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  width: number; // drawn
  height: number;
  box: { width: number; height: number }; // the viewer's content box
  rendering: string;
  checker: string; // the viewer's background-image
}

// Moment is the audio viewer at one point.
export interface Moment {
  button: string; // button.play's text, its keycap's included
  buttonCap: string;
  playing: boolean; // the viewer's <audio> is not paused
  currentTime: number;
  duration: number;
  time: string; // .time
  played: number; // .played's width over .progress's inner width
}

export interface Played {
  head: Headed;
  src: string; // the <audio>'s src, as a path
  controls: boolean;
  pressable: boolean; // button.play is .button.frame.pressable
  progressFrame: boolean;
  start: Moment; // loaded, nothing played
  playing: Moment; // after a click on play, a while later
  paused: Moment; // after a second click
  sought: Moment; // after a click at the progress's middle
  spaced: Moment; // after space
}

export interface Fonted {
  head: Headed;
  label: string; // the sample field's .field-label
  inField: boolean; // input.sample-input is inside a .field
  value: string; // its value
  lines: { text: string; size: number; family: string; ratio: number }[];
  loaded: string[]; // the families of the loaded FontFaces
}

// Unviewed is one asset with no preview.
export interface Unviewed {
  path: string;
  head: Headed;
  noPreview: string;
  ext: string;
  media: number; // img, audio, video, object, iframe, embed in the viewer
}

export interface Noned {
  model: Unviewed;
  other: Unviewed;
  archive: Unviewed;
}

export interface Errored {
  tokens: Tokens;
  font: Headed; // the broken font's page, once its error shows
  unknown: { text: string; color: string; visible: boolean }; // main .message on /a/<no such id>
}

export interface Report {
  errors: string[];
  failure: string;
  result: Imaged | Played | Fonted | Noned | Errored | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function headed(page: Page): Promise<Headed> {
  const s = "section.asset .panel";
  const kind = await page.evaluate(() => {
    const v = document.querySelector("section.asset .panel .viewer");
    return {
      kind: ["image", "audio", "font", "none"].find((k) => v?.classList.contains(k)) ?? "",
      frame: v?.classList.contains("frame") ?? false,
    };
  });
  const msg = page.locator("section.asset .message");
  return {
    name: await textOf(page, `${s} .heading h2`),
    scale: await textOf(page, `${s} .heading .scale`),
    heading: await boxOf(page, `${s} .heading`),
    panel: await boxOf(page, s),
    viewer: await boxOf(page, `${s} .viewer`),
    viewerKind: kind.kind,
    viewerFrame: kind.frame,
    message: await boxOf(page, `${s} .message`),
    messages: await msg.count(),
    messageText: await textOf(page, "section.asset .message"),
    messageColor: (await msg.count()) === 0 ? "" : await msg.first().evaluate((e) => getComputedStyle(e).color),
  };
}

async function image(page: Page): Promise<Imaged> {
  await openAsset(page, url, await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png"));
  await page.waitForFunction(() => {
    const img = document.querySelector("section.asset .viewer.image img");
    return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
  });
  await page.waitForTimeout(100);
  const drawn = await page.evaluate(() => {
    const v = document.querySelector("section.asset .viewer") as HTMLElement;
    const img = v.querySelector("img") as HTMLImageElement;
    const r = img.getBoundingClientRect();
    const vs = getComputedStyle(v);
    return {
      src: img.getAttribute("src") ?? "",
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      width: r.width,
      height: r.height,
      box: {
        width: v.clientWidth - parseFloat(vs.paddingLeft) - parseFloat(vs.paddingRight),
        height: v.clientHeight - parseFloat(vs.paddingTop) - parseFloat(vs.paddingBottom),
      },
      rendering: getComputedStyle(img).imageRendering,
      checker: vs.backgroundImage,
    };
  });
  await shot(page, "image");
  return { tokens: await tokens(page), head: await headed(page), ...drawn };
}

async function moment(page: Page): Promise<Moment> {
  return page.evaluate(() => {
    const v = document.querySelector("section.asset .viewer.audio") as HTMLElement;
    const a = v.querySelector("audio") as HTMLAudioElement;
    const b = v.querySelector("button.play");
    const p = v.querySelector(".progress") as HTMLElement;
    const played = v.querySelector(".played") as HTMLElement | null;
    return {
      button: (b?.textContent ?? "").trim(),
      buttonCap: (b?.querySelector(".keycap")?.textContent ?? "").trim(),
      playing: !a.paused,
      currentTime: a.currentTime,
      duration: a.duration,
      time: (v.querySelector(".time")?.textContent ?? "").trim(),
      played: played === null || p.clientWidth === 0 ? -1 : played.getBoundingClientRect().width / p.clientWidth,
    };
  });
}

async function audio(page: Page): Promise<Played> {
  await openAsset(page, url, await idOf(url, "theme_long", "assets/kenney.zip", "Audio/theme_long.wav"));
  await page.waitForSelector("section.asset .viewer.audio button.play");
  await page.waitForFunction(() => {
    const a = document.querySelector("section.asset .viewer.audio audio");
    return a instanceof HTMLAudioElement && a.readyState >= 1;
  });
  const parts = await page.evaluate(() => {
    const v = document.querySelector("section.asset .viewer.audio") as HTMLElement;
    const a = v.querySelector("audio") as HTMLAudioElement;
    const b = v.querySelector("button.play");
    return {
      src: new URL(a.currentSrc || a.src, location.href).pathname,
      controls: a.controls,
      pressable: b !== null && ["button", "frame", "pressable"].every((c) => b.classList.contains(c)),
      progressFrame: v.querySelector(".progress")?.classList.contains("frame") ?? false,
    };
  });
  const start = await moment(page);
  const button = page.locator("section.asset .viewer.audio button.play");
  await button.click();
  await page.waitForFunction(() => ((document.querySelector("section.asset .viewer audio") as HTMLAudioElement).currentTime > 0.3));
  const playing = await moment(page);
  await shot(page, "audio-playing");
  await button.click();
  await page.waitForFunction(() => (document.querySelector("section.asset .viewer audio") as HTMLAudioElement).paused);
  await page.waitForTimeout(200);
  const paused = await moment(page);
  const bar = await boxOf(page, "section.asset .viewer.audio .progress");
  await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.waitForFunction(() => (document.querySelector("section.asset .viewer audio") as HTMLAudioElement).currentTime > 200);
  await page.waitForTimeout(300);
  const sought = await moment(page);
  await shot(page, "audio-sought");
  await page.locator("section.asset .panel .heading").click();
  await page.keyboard.press(" ");
  await page
    .waitForFunction(() => !(document.querySelector("section.asset .viewer audio") as HTMLAudioElement).paused, null, { timeout: 3_000 })
    .catch(() => undefined);
  const spaced = await moment(page);
  return { head: await headed(page), ...parts, start, playing, paused, sought, spaced };
}

async function font(page: Page): Promise<Fonted> {
  await openAsset(page, url, await idOf(url, "pickup_pixel", "assets/pickup.zip", "Fonts/pickup_pixel.ttf"));
  await page.waitForSelector("section.asset .viewer.font .font-sample");
  await page.evaluate(() => document.fonts.ready);
  const out = await page.evaluate(() => {
    const v = document.querySelector("section.asset .viewer.font") as HTMLElement;
    const input = v.querySelector("input.sample-input") as HTMLInputElement | null;
    const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    return {
      label: (input?.closest(".field")?.querySelector(".field-label")?.textContent ?? "").trim(),
      inField: input?.closest(".field") != null,
      value: input?.value ?? "",
      lines: [...v.querySelectorAll(".font-sample")].map((el) => {
        const cs = getComputedStyle(el);
        const text = (el.textContent ?? "").trim();
        const size = parseFloat(cs.fontSize);
        ctx.font = `${cs.fontSize} ${cs.fontFamily}`;
        return { text, size, family: cs.fontFamily, ratio: text === "" ? 0 : ctx.measureText(text).width / (text.length * size) };
      }),
      loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/^"|"$/g, "")),
    };
  });
  await shot(page, "font");
  return { head: await headed(page), ...out };
}

async function unviewed(page: Page, words: string, path: string): Promise<Unviewed> {
  await openAsset(page, url, await idOf(url, words, "assets/pickup.zip", path));
  await page.waitForSelector("section.asset .viewer.none .no-preview");
  const out = await page.evaluate(() => {
    const v = document.querySelector("section.asset .viewer") as HTMLElement;
    return {
      noPreview: (v.querySelector(".no-preview")?.textContent ?? "").trim(),
      ext: (v.querySelector(".ext")?.textContent ?? "").trim(),
      media: v.querySelectorAll("img, audio, video, object, iframe, embed").length,
    };
  });
  await shot(page, words);
  return { path, head: await headed(page), ...out };
}

async function none(page: Page): Promise<Noned> {
  return {
    model: await unviewed(page, "pickup_crate", "Models/pickup_crate.glb"),
    other: await unviewed(page, "pickup_sfx", "Audio/pickup_sfx.flp"),
    archive: await unviewed(page, "pickup_extra", "pickup_extra.unitypackage"),
  };
}

async function error(page: Page): Promise<Errored> {
  await openAsset(page, url, await idOf(url, "cell_09500", "assets/grid.zip", "Cells/cell_09500.ttf"));
  await page.waitForFunction(() => (document.querySelector("section.asset .message")?.textContent ?? "").trim() !== "");
  const font = await headed(page);
  await shot(page, "error-font");
  await page.goto(`${url}/a/zzzzzzzzzz`);
  await page.waitForFunction(() => (document.querySelector("main .message")?.textContent ?? "").trim() !== "");
  const unknown = await page.locator("main .message").first().evaluate((e) => ({
    text: (e.textContent ?? "").trim(),
    color: getComputedStyle(e).color,
    visible: e.getBoundingClientRect().height > 0,
  }));
  await shot(page, "error-unknown");
  return { tokens: await tokens(page), font, unknown };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { image, audio, font, none, error };

const browser = await chromium.launch({
  executablePath: process.env.BURK_CHROME,
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
try {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  // the unknown id's 404 and the broken font's decoding are the browser's own
  // console lines, not the page's errors.
  watch(page, report.errors, scenario === "error" ? /404|OTS parsing|downloaded font/ : null);
  const run = scenarios[scenario];
  if (run === undefined) throw new Error(`no scenario ${scenario}: want one of ${Object.keys(scenarios).join(", ")}`);
  report.result = await run(page);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
