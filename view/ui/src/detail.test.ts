// the asset page's pure parts: the image's whole-number scale, the facts as
// burk info prints them, and the words of the tag field.
import { describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { factsOf, imageScale, tagWords } from "./detail";

describe("imageScale", () => {
  const cases: [string, [number, number, number, number], number][] = [
    ["a small image is scaled by the largest whole number that fits", [16, 16, 800, 600], 37],
    ["the tighter side decides: a wide image by its width", [64, 16, 640, 480], 10],
    ["the tighter side decides: a tall image by its height", [8, 32, 800, 600], 18],
    ["an image that fits exactly twice is scaled by 2", [100, 50, 200, 100], 2],
    ["an image that fits 1.67 times is drawn as it is, never by a fraction above 1", [300, 300, 500, 500], 1],
    ["an image as large as the box is drawn as it is", [500, 400, 500, 400], 1],
    ["an image larger than the box shrinks to fit it", [1000, 500, 500, 500], 0.5],
    ["a tall image larger than the box shrinks by its height", [200, 1200, 800, 600], 0.5],
    ["an image of unknown width is drawn as it is", [0, 16, 800, 600], 1],
    ["an image of unknown height is drawn as it is", [16, 0, 800, 600], 1],
  ];
  for (const [name, [w, h, bw, bh], want] of cases) {
    test(name, () => {
      expect(imageScale(w, h, bw, bh)).toBe(want);
    });
  }

  test("a scale above 1 is always a whole number", () => {
    for (let w = 1; w <= 64; w += 7) {
      for (let h = 1; h <= 64; h += 5) {
        const s = imageScale(w, h, 777, 555);
        expect(s >= 1 && Number.isInteger(s)).toBe(true);
        expect(w * s <= 777 && h * s <= 555).toBe(true);
        expect(w * (s + 1) > 777 || h * (s + 1) > 555).toBe(true);
      }
    }
  });
});

describe("factsOf", () => {
  const image: Asset = {
    id: "k7q2m4xw9d", kind: "image", pack: "assets/kenney.zip", path: "2D assets/Tiles/door_open.png",
    size: 1234, crc32: "0a1b2c3d", width: 64, height: 64, tags: ["door", "ui"],
  };
  const sound: Asset = {
    id: "3f8hq1z0ab", kind: "audio", pack: "assets/kevin-macleod", path: "Footsteps/footstep_grass.ogg",
    size: 20480, duration_ms: 420,
  };

  test("an image's facts are burk info's lines, in its order, without the tags", () => {
    expect(factsOf(image)).toEqual([
      ["id", "k7q2m4xw9d"],
      ["kind", "image"],
      ["pack", "assets/kenney.zip"],
      ["path", "2D assets/Tiles/door_open.png"],
      ["size", "1234"],
      ["crc32", "0a1b2c3d"],
      ["dimensions", "64x64"],
    ]);
  });

  test("a sound's length is in seconds as burk info prints it, what is unknown left out", () => {
    expect(factsOf(sound)).toEqual([
      ["id", "3f8hq1z0ab"],
      ["kind", "audio"],
      ["pack", "assets/kevin-macleod"],
      ["path", "Footsteps/footstep_grass.ogg"],
      ["size", "20480"],
      ["duration", "0.42s"],
    ]);
  });

  test("a length prints its milliseconds with no float noise", () => {
    const d = (ms: number) => factsOf({ ...sound, duration_ms: ms }).find(([k]) => k === "duration")?.[1];
    expect(d(3970)).toBe("3.97s");
    expect(d(1000)).toBe("1s");
    expect(d(125_500)).toBe("125.5s");
  });

  test("a font with neither size in pixels nor length has only the first facts", () => {
    const font: Asset = { id: "f0f0f0f0f0", kind: "font", pack: "assets/fonts", path: "blocky.ttf", size: 900 };
    expect(factsOf(font).map(([k]) => k)).toEqual(["id", "kind", "pack", "path", "size"]);
  });
});

describe("tagWords", () => {
  const cases: [string, string, string[]][] = [
    ["words are split at spaces", "ui cozy", ["ui", "cozy"]],
    ["and at commas, empty ones dropped", "  ui,cozy ,, medieval ", ["ui", "cozy", "medieval"]],
    ["nothing typed is no word", "   ", []],
    ["a word is kept as typed: the server lower-cases it", "Cozy", ["Cozy"]],
    ["a word the server refuses is kept whole, so its error names it", "two-words", ["two-words"]],
  ];
  for (const [name, input, want] of cases) {
    test(name, () => {
      expect(tagWords(input)).toEqual(want);
    });
  }
});
