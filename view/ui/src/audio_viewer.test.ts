import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { audioViewer } from "./audio_viewer";
import { createSavedSettings } from "./view_state";
import { dropdownDocument, thresholdOptions, thresholdTrigger } from "../testdata/dropdown_document";
import { createTrimDefault, type TrimDefault } from "./trim_default";
import { createWaveQueue } from "./wave_queue";
import { classes, elements, fake, fakeDocument, FakeElement, fire } from "../testdata/fake_document";

let frames: Map<number, FrameRequestCallback>;
let next: number;
let savedFetch: typeof fetch;
let savedResizeObserver: unknown;
beforeEach(() => {
  savedFetch = globalThis.fetch;
  savedResizeObserver = Reflect.get(globalThis, "ResizeObserver");
  frames = new Map();
  next = 0;
  Reflect.set(globalThis, "document", fakeDocument);
  Reflect.set(globalThis, "requestAnimationFrame", (cb: FrameRequestCallback) => { frames.set(++next, cb); return next; });
  Reflect.set(globalThis, "cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => {
  globalThis.fetch = savedFetch;
  if (savedResizeObserver === undefined) Reflect.deleteProperty(globalThis, "ResizeObserver");
  else Reflect.set(globalThis, "ResizeObserver", savedResizeObserver);
  for (const key of ["document", "requestAnimationFrame", "cancelAnimationFrame"]) Reflect.deleteProperty(globalThis, key);
});

function setup() {
  const viewer = audioViewer({ duration_ms: 800, size: 100_000_000 } as Asset, "/sound", {});
  const root = fake(viewer.element);
  const host = new FakeElement("body");
  host.appendChild(root);
  const nodes = elements(root);
  const audio = nodes.find((e) => e.tagName === "audio")!;
  const played = nodes.find((e) => classes(e).includes("played"))!;
  const wave = nodes.find((e) => classes(e).includes("wave"))!;
  Object.assign(audio, { paused: false, ended: false, currentTime: 0, duration: 0.8 });
  Object.defineProperty(root, "isConnected", { get: () => root.parentNode !== null });
  Object.defineProperty(audio, "isConnected", { get: () => root.parentNode !== null });
  Object.defineProperty(wave.style, "setProperty", { value: (key: string, value: string) => { wave.style[key] = value; } });
  fire(audio, "play");
  return { root, audio, played, wave };
}

function frame() {
  expect(frames.size).toBe(1);
  const [id, callback] = [...frames][0]!;
  frames.delete(id);
  callback(0);
}

test("a playing short sound updates both playhead layers on successive animation frames without timeupdate", () => {
  const { audio, played, wave } = setup();
  for (const [at, percent] of [[0.2, "25%"], [0.4, "50%"]] as const) {
    Reflect.set(audio, "currentTime", at);
    frame();
    expect(played.style.width).toBe(percent);
    expect(wave.style["--played"]).toBe(percent);
  }
  expect(frames.size).toBe(1);
});

for (const event of ["pause", "ended"] as const) {
  test(`${event} cancels the pending animation frame`, () => {
    const { audio } = setup();
    expect(frames.size).toBe(1);
    Reflect.set(audio, event === "pause" ? "paused" : "ended", true);
    fire(audio, event);
    expect(frames.size).toBe(0);
  });
}

test("a disconnected viewer stops scheduling animation frames", () => {
  const { root } = setup();
  expect(frames.size).toBe(1);
  root.remove();
  frame();
  expect(frames.size).toBe(0);
});

// trimmable is a viewer of a 9 s sound whose peaks are never decoded, and
// every peaks fetch it asked for.
function trimmable(initial: boolean, size = 100, answer?: () => Response, savedTrim?: TrimDefault) {
  const failed: string[] = [];
  let pauses = 0;
  const asked: { url: string; signal: AbortSignal }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    asked.push({ url, signal: init!.signal! });
    return answer ? Promise.resolve(answer()) : new Promise<Response>(() => undefined);
  }) as unknown as typeof fetch;
  const trim = savedTrim ?? createTrimDefault();
  if (savedTrim === undefined) trim.set(initial);
  const viewer = audioViewer({ duration_ms: 9000, size } as Asset, "/sound", { trim, failed: (m: string) => void failed.push(m) });
  const nodes = elements(fake(viewer.element));
  const audio = nodes.find((e) => e.tagName === "audio")!;
  Object.assign(audio, { paused: false, currentTime: 4, duration: NaN, pause: () => void pauses++ });
  const wave = nodes.find((e) => classes(e).includes("wave"))!;
  Object.defineProperty(wave.style, "setProperty", { value: () => undefined });
  const controls = elements(fake(viewer.controls!));
  const button = controls.find((e) => classes(e).includes("trim"))!;
  const time = () => fake(controls.find((e) => classes(e).includes("time")) as never).textContent;
  return { asked, failed, pauses: () => pauses, audio, button, trim, viewer, time, done: () => void (globalThis.fetch = real) };
}

test("trim starts from the saved default and reloads the sound and its peaks, dropping the fetch before", () => {
  const { asked, pauses, audio, button, viewer, time, done } = trimmable(false);
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(audio.getAttribute("src")).toBe("/sound");
  expect(time()).toBe("0:00 / 0:09");
  expect(pauses()).toBe(0);
  fire(button, "click");
  expect(pauses()).toBe(1);
  expect(Reflect.get(audio, "currentTime")).toBe(0);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(audio.getAttribute("src")).toBe("/sound?trim=1&db=-40");
  // the index's duration is not the trimmed sound's.
  expect(time()).toBe("0:00 / 0:00");
  expect(asked.map((f) => [f.url, f.signal.aborted])).toEqual([["/sound", true], ["/sound?trim=1&db=-40", false]]);
  Reflect.set(audio, "duration", 3);
  fire(audio, "loadedmetadata");
  expect(time()).toBe("0:00 / 0:03");
  viewer.leave();
  expect(asked[1]!.signal.aborted).toBe(true);
  done();
});

test("a default arriving after the viewer is drawn trims it, until the viewer is left", () => {
  const { audio, button, trim, viewer, done } = trimmable(false);
  trim.set(true);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(audio.getAttribute("src")).toBe("/sound?trim=1&db=-40");
  viewer.leave();
  trim.set(false);
  expect(audio.getAttribute("src")).toBe("/sound?trim=1&db=-40");
  done();
});

const refuse = () => Response.json({ error: "ffmpeg is missing" }, { status: 500 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a refusal to trim reaches failed once, from the peaks' fetch", async () => {
  const { audio, failed, done } = trimmable(true, 100, refuse);
  fire(audio, "error");
  await settle();
  expect(failed).toEqual(["ffmpeg is missing"]);
  done();
});

test("a sound too large to decode asks for the refusal when the <audio> fails", async () => {
  const { asked, audio, failed, done } = trimmable(true, 49 * 1024 * 1024, refuse);
  await settle();
  expect(asked).toEqual([]);
  fire(audio, "error");
  await settle();
  expect(asked.map((f) => f.url)).toEqual(["/sound?trim=1&db=-40"]);
  expect(failed).toEqual(["ffmpeg is missing"]);
  done();
});

test("the whole sound's kept peaks are not fetched again, the trimmed sound's are", () => {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = ((url: string) => {
    asked.push(url);
    return new Promise<Response>(() => undefined);
  }) as unknown as typeof fetch;
  Reflect.set(globalThis, "ResizeObserver", class { observe(): void {} disconnect(): void {} });
  const waves = createWaveQueue(() => new Promise<number[] | null>(() => undefined));
  waves.keep("a", [1]);
  const viewer = audioViewer({ id: "a", duration_ms: 800, size: 100 } as Asset, "/sound", { waves });
  expect(asked).toEqual([]);
  const button = elements(fake(viewer.controls!)).find((e) => classes(e).includes("trim"))!;
  const audio = elements(fake(viewer.element)).find((e) => e.tagName === "audio")!;
  const wave = elements(fake(viewer.element)).find((e) => classes(e).includes("wave"))!;
  Object.assign(audio, { pause: () => undefined });
  Object.defineProperty(wave.style, "setProperty", { value: () => undefined });
  fire(button, "click");
  expect(asked).toEqual(["/sound?trim=1&db=-40"]);
  viewer.leave();
  globalThis.fetch = real;
  Reflect.deleteProperty(globalThis, "ResizeObserver");
});

test("the saved threshold is selected and changing it reloads the audio and peaks together", () => {
  const doc = dropdownDocument();
  const saved = createSavedSettings(() => undefined);
  saved.remember({ roots: [], games: "", theme: "system", hide_dotfiles: true, strip_audio_silence: true, audio_trim_db: -36 });
  const { audio, asked, viewer, button, done } = trimmable(true, 100, undefined, saved.trim);
  try {
    const controls = fake(viewer.controls);
    doc.body.appendChild(controls);
    const trigger = thresholdTrigger(controls);
    expect(trigger.parentNode).toBe(button.parentNode);
    expect(classes(trigger).includes("dropdown-trigger")).toBe(true);
    expect(trigger.textContent.includes("-36 dB")).toBe(true);
    expect(audio.getAttribute("src")).toBe("/sound?trim=1&db=-36");
    fire(trigger, "click");
    const options = thresholdOptions(doc.body);
    expect(options.map((e) => e.textContent)).toEqual(["-50 dB", "-40 dB", "-36 dB", "-30 dB"]);
    expect(options.find((e) => e.getAttribute("aria-selected") === "true")?.textContent).toBe("-36 dB");
    fire(options[3]!, "click");
    expect(audio.getAttribute("src")).toBe("/sound?trim=1&db=-30");
    expect(asked.map((f) => [f.url, f.signal.aborted])).toEqual([["/sound?trim=1&db=-36", true], ["/sound?trim=1&db=-30", false]]);
    fire(button, "click");
    expect(audio.getAttribute("src")).toBe("/sound");
    fire(button, "click");
    expect(audio.getAttribute("src")).toBe("/sound?trim=1&db=-30");
  } finally {
    viewer.leave();
    done();
    doc.restore();
  }
});

test("a saved non-default threshold arriving after the viewer is drawn applies to its audio and peaks", () => {
  const doc = dropdownDocument();
  const saved = createSavedSettings(() => undefined);
  const { audio, asked, viewer, done } = trimmable(false, 100, undefined, saved.trim);
  try {
    saved.remember({ roots: [], games: "", theme: "system", hide_dotfiles: true, strip_audio_silence: true, audio_trim_db: -30 });
    expect(audio.getAttribute("src")).toBe("/sound?trim=1&db=-30");
    expect(asked[0]!.signal.aborted).toBe(true);
    expect(asked[asked.length - 1]!.url).toBe("/sound?trim=1&db=-30");
    expect(thresholdTrigger(fake(viewer.controls)).textContent.includes("-30 dB")).toBe(true);
  } finally {
    viewer.leave();
    done();
    doc.restore();
  }
});
