// a sound's waveform (waveform.ts): its peaks, scaled to the loudest, and
// the bars cut from them, in whole steps about the middle.
import { expect, test } from "bun:test";
import { barsPath, peaksOf } from "./waveform";

test("peaksOf keeps the loudest of each part, the loudest of all 1", () => {
  expect(peaksOf([0.1, -0.5, 0, 0.25], 2)).toEqual([1, 0.5]);
});

test("peaksOf of silence, or of fewer samples than parts, is never NaN", () => {
  expect(peaksOf([0, 0, 0, 0], 2)).toEqual([0, 0]);
  expect(peaksOf([], 2)).toEqual([0, 0]);
  expect(peaksOf([0.5], 2)).toEqual([1, 0]);
});

test("barsPath draws a bar per 6 px, a silent one still 4 px tall", () => {
  expect(barsPath([1, 0], 10, 40)).toBe('path("M0 0h4v40h-4zM6 18h4v4h-4z")');
});
