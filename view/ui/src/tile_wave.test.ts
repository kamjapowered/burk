// an audio tile's face (tile.ts): the glyph and its length until the peaks
// are in, then the waveform and its length.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { bagFace, fillWave, renderTile } from "./tile";
import { createWaveQueue } from "./wave_queue";
import { classes, elements, fake, fakeDocument } from "../testdata/fake_document";

beforeEach(() => void Reflect.set(globalThis, "document", fakeDocument));
afterEach(() => void Reflect.deleteProperty(globalThis, "document"));

const sound = { id: "a", kind: "audio", path: "sfx/hit.wav", size: 100, duration_ms: 500 } as Asset;
const never = () => new Promise<number[] | null>(() => undefined);
const bars = (el: HTMLElement) => elements(fake(el)).filter((e) => classes(e).includes("wave-bars"));
const glyphs = (el: HTMLElement) => elements(fake(el)).filter((e) => e.getAttribute("data-icon") !== null || classes(e).includes("icon"));
const face = (el: HTMLElement) => fake(el).childNodes[0] as ReturnType<typeof fake>;

test("an audio tile with no peaks yet shows the glyph and its length", () => {
  const el = renderTile(sound, 0, false, undefined, createWaveQueue(never));
  expect(bars(el)).toHaveLength(0);
  expect(glyphs(el).length > 0).toBe(true);
  expect(face(el).textContent).toBe("0.5 s");
});

test("kept peaks are drawn at once in the glyph's place, the length staying", () => {
  const waves = createWaveQueue(never);
  waves.keep("a", [1, 0.5]);
  const el = renderTile(sound, 0, true, undefined, waves);
  expect(bars(el)).toHaveLength(1);
  expect(bars(el)[0]!.style.clipPath!.startsWith('path("M0 0h4v64')).toBe(true);
  expect(glyphs(el)).toHaveLength(0);
  expect(face(el).textContent).toBe("0.5 s");
  fillWave(el, sound, waves);
  expect(bars(el)).toHaveLength(1);
});

test("a compact row keeps the audio glyph", () => {
  const face = bagFace(sound) as HTMLElement;
  expect(bars(face)).toHaveLength(0);
  expect(classes(fake(face))).toEqual(["icon", "icon-audio"]);
});
