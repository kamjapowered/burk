// the asset page's main panel in a real browser (decisions/0013, 0009,
// docs/design.md), on harness.ts's served root, driven by viewer_drive.ts at
// the figma frames' size: page "4 · screens", section asset, the viewer of
// each kind (page "3 · components", viewer) and the error line. behaviour
// and structure, never pixels. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Box } from "./asset_page";
import type { Errored, Fonted, Headed, Imaged, Moment, Noned, Played, Report } from "./viewer_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = ran.get(name) ?? drive<Report>(served, "viewer_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

const bottom = (b: Box) => b.y + b.height;
const right = (b: Box) => b.x + b.width;

// wantPanel is figma's main panel: from 24 px under the 64 px bar to 24 px
// above the window's foot, 1032 px wide at 1440; its heading 16 px in, the
// viewer under it, 16 px from the panel's sides and foot.
function wantPanel(h: Headed): void {
  expect(h.panel).toEqual({ x: 24, y: 88, width: 1032, height: 788 });
  expect(h.heading.y).toBe(h.panel.y + 16);
  expect(h.viewer.x).toBe(h.panel.x + 16);
  expect(right(h.viewer)).toBe(right(h.panel) - 16);
  expect(bottom(h.viewer)).toBe(bottom(h.panel) - 16);
  expect(h.viewer.y >= bottom(h.heading)).toBe(true);
  expect(h.viewerFrame).toBe(true);
}

// wantQuiet is the error line while nothing went wrong: the page's one
// .message, empty.
function wantQuiet(h: Headed): void {
  expect(h.messages).toBe(1);
  expect(h.messageText).toBe("");
}

// secondsOf reads a time as the viewer writes it: "0.4 s" or "5:00".
function secondsOf(t: string): number {
  const s = t.match(/^([0-9]+\.[0-9]) s$/);
  if (s !== null) return Number(s[1]);
  const m = t.match(/^([0-9]+):([0-9]{2})$/);
  if (m !== null) return Number(m[1]) * 60 + Number(m[2]);
  throw new Error(`not a time: ${JSON.stringify(t)}`);
}

// wantTime checks .time is "<played> of 10:00", the played part within
// slack seconds of where the sound is.
function wantTime(m: Moment, slack: number): void {
  const parts = m.time.split(" of ");
  expect(parts).toHaveLength(2);
  expect(parts[1]).toBe("10:00");
  expect(Math.abs(secondsOf(parts[0]) - m.currentTime) <= slack).toBe(true);
}

test("the asset page's heading is the file's name, over the viewer in the main panel", () => {
  const r = scenario<Imaged>("image");
  expect(r.head.name).toBe("pickup_gem_blue.png");
  expect(r.head.viewerKind).toBe("image");
  wantPanel(r.head);
  wantQuiet(r.head);
}, 60_000);

test("the image viewer: /raw drawn at the largest whole scale that fits, pixelated, on the checkerboard; the heading says the scale", () => {
  const r = scenario<Imaged>("image");
  expect(r.src.startsWith("/raw/")).toBe(true);
  expect([r.naturalWidth, r.naturalHeight]).toEqual([11, 9]);
  const k = r.width / 11;
  expect(Number.isInteger(k)).toBe(true);
  expect(r.height).toBe(9 * k);
  expect(11 * k <= r.box.width && 9 * k <= r.box.height).toBe(true);
  expect(11 * (k + 1) > r.box.width || 9 * (k + 1) > r.box.height).toBe(true);
  expect(r.head.scale).toBe(`×${k}`);
  expect(r.rendering).toBe("pixelated");
  expect(r.checker).not.toBe("none");
}, 60_000);

test("the audio viewer: a play button with its space key, a framed progress bar and the time, the <audio> without controls", () => {
  const r = scenario<Played>("audio");
  expect(r.head.name).toBe("theme_long.wav");
  expect(r.head.viewerKind).toBe("audio");
  expect(r.head.scale).toBe("");
  wantPanel(r.head);
  wantQuiet(r.head);
  expect(r.src.startsWith("/raw/")).toBe(true);
  expect(r.controls).toBe(false);
  expect(r.pressable).toBe(true);
  expect(r.progressFrame).toBe(true);
  expect(r.start.button.startsWith("play")).toBe(true);
  expect(r.start.buttonCap).toBe("space");
  expect(r.start.playing).toBe(false);
  expect(r.start.time).toBe("0.0 s of 10:00");
  expect(r.start.played >= 0 && r.start.played < 0.01).toBe(true);
}, 60_000);

test("play plays, and reads pause while it plays; the time follows the sound", () => {
  const r = scenario<Played>("audio");
  expect(r.playing.playing).toBe(true);
  expect(r.playing.button.startsWith("pause")).toBe(true);
  wantTime(r.playing, 1);
}, 60_000);

test("pause stops the sound where it is, and reads play again", () => {
  const r = scenario<Played>("audio");
  expect(r.paused.playing).toBe(false);
  expect(r.paused.button.startsWith("play")).toBe(true);
  expect(r.paused.currentTime > 0.3).toBe(true);
  wantTime(r.paused, 1);
}, 60_000);

test("a click on the progress bar seeks there: the bar and the time show it", () => {
  const r = scenario<Played>("audio");
  expect(Math.abs(r.sought.currentTime - r.sought.duration / 2) < r.sought.duration * 0.03).toBe(true);
  expect(Math.abs(r.sought.played - r.sought.currentTime / r.sought.duration) < 0.02).toBe(true);
  wantTime(r.sought, 2);
}, 60_000);

test("space plays the asset's sound on its page", () => {
  const r = scenario<Played>("audio");
  expect(r.spaced.playing).toBe(true);
  expect(r.spaced.button.startsWith("pause")).toBe(true);
}, 60_000);

test("the font viewer: a sample field, then the sample, the capitals, the small letters and digits, larger first, in the font", () => {
  const r = scenario<Fonted>("font");
  expect(r.head.name).toBe("pickup_pixel.ttf");
  expect(r.head.viewerKind).toBe("font");
  wantPanel(r.head);
  wantQuiet(r.head);
  expect(r.label).toBe("sample");
  expect(r.inField).toBe(true);
  expect(r.value).toBe("the quick brown fox jumps over the lazy dog");
  expect(r.lines.map((l) => l.text)).toEqual([
    r.value,
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "abcdefghijklmnopqrstuvwxyz 0123456789",
  ]);
  const sizes = r.lines.map((l) => l.size);
  expect(sizes[0] > sizes[1] && sizes[1] > sizes[2]).toBe(true);
  for (const l of r.lines) {
    expect(r.loaded.some((f) => l.family.includes(f))).toBe(true);
    // the font draws every glyph two ems wide: a line in it measures 2.
    expect(l.ratio > 1.9).toBe(true);
  }
}, 60_000);

test("no viewer for a model or other file: no preview and the extension, nothing loaded", () => {
  const r = scenario<Noned>("none");
  for (const [u, name, ext] of [[r.model, "pickup_crate.glb", ".glb"], [r.other, "pickup_sfx.flp", ".flp"]] as const) {
    expect({ name: u.head.name, kind: u.head.viewerKind, noPreview: u.noPreview, ext: u.ext, media: u.media, scale: u.head.scale })
      .toEqual({ name, kind: "none", noPreview: "no preview", ext, media: 0, scale: "" });
    wantPanel(u.head);
    wantQuiet(u.head);
  }
}, 60_000);

test("a file not indexed (a .unitypackage) has the same viewer, saying it is not indexed", () => {
  const r = scenario<Noned>("none");
  const u = r.archive;
  expect({ name: u.head.name, kind: u.head.viewerKind, noPreview: u.noPreview, ext: u.ext, media: u.media })
    .toEqual({ name: "pickup_extra.unitypackage", kind: "none", noPreview: "no preview", ext: ".unitypackage · not indexed", media: 0 });
  wantPanel(u.head);
}, 60_000);

test("the error line: a font that does not load says so in --accent, under the heading, over the viewer", () => {
  const r = scenario<Errored>("error");
  const h = r.font;
  expect(h.messages).toBe(1);
  expect(h.messageText.includes("the font did not load")).toBe(true);
  expect(h.messageColor).toBe(r.tokens.accent);
  expect(h.message.y >= bottom(h.heading)).toBe(true);
  expect(bottom(h.message) <= h.viewer.y).toBe(true);
  expect(h.message.x).toBe(h.heading.x);
}, 60_000);

test("the error line: an id no asset has shows the server's error in --accent", () => {
  const r = scenario<Errored>("error");
  expect(r.unknown.text).not.toBe("");
  expect(r.unknown.visible).toBe(true);
  expect(r.unknown.color).toBe(r.tokens.accent);
}, 60_000);
