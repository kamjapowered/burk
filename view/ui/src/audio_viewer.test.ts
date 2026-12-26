import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { audioViewer } from "./audio_viewer";
import { classes, elements, fake, fakeDocument, FakeElement, fire } from "../testdata/fake_document";

let frames: Map<number, FrameRequestCallback>;
let next: number;
beforeEach(() => {
  frames = new Map();
  next = 0;
  Reflect.set(globalThis, "document", fakeDocument);
  Reflect.set(globalThis, "requestAnimationFrame", (cb: FrameRequestCallback) => { frames.set(++next, cb); return next; });
  Reflect.set(globalThis, "cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => {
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
