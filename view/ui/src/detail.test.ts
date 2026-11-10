// the asset page's pure parts: the image's whole-number scale and how the
// heading writes it, the pack's facts and sizes as the side writes them,
// and the words of the tag field.
import { describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { assetFacts, imageScale, scaleText, sizeText, tagWords } from "./detail";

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

describe("assetFacts", () => {
  const image: Asset = {
    id: "k7q2m4xw9d", kind: "image", pack: "assets/kenney.zip", path: "2D assets/Tiles/door_open.png",
    size: 412, crc32: "0a1b2c3d", width: 11, height: 9, tags: ["door", "ui"],
  };
  const sound: Asset = {
    id: "3f8hq1z0ab", kind: "audio", pack: "assets/kevin-macleod", path: "Footsteps/footstep_grass.ogg",
    size: 6349, duration_ms: 420,
  };

  test("an image's facts are its path, kind and extension, size, dimensions and id, in that order", () => {
    expect(assetFacts(image)).toEqual([
      ["path", "2D assets/Tiles/door_open.png"],
      ["kind", "image · png"],
      ["size", "412 B"],
      ["dimensions", "11 × 9"],
      ["id", "k7q2m4xw9d"],
    ]);
  });

  test("a sound's length is its duration, as a slot writes it", () => {
    expect(assetFacts(sound)).toEqual([
      ["path", "Footsteps/footstep_grass.ogg"],
      ["kind", "audio · ogg"],
      ["size", "6.2 KB"],
      ["duration", "0.4 s"],
      ["id", "3f8hq1z0ab"],
    ]);
    expect(assetFacts({ ...sound, duration_ms: 600_000 }).find(([k]) => k === "duration")?.[1]).toBe("10:00");
  });

  test("what is unknown is left out; a file with no extension shows its kind alone", () => {
    const file: Asset = { id: "f0f0f0f0f0", kind: "other", pack: "assets/fonts", path: "Docs/README", size: 900 };
    expect(assetFacts(file)).toEqual([
      ["path", "Docs/README"],
      ["kind", "other"],
      ["size", "900 B"],
      ["id", "f0f0f0f0f0"],
    ]);
  });

  test("the extension is lower case", () => {
    expect(assetFacts({ ...image, path: "Tiles/DOOR.PNG" }).find(([k]) => k === "kind")?.[1]).toBe("image · png");
  });
});

describe("sizeText", () => {
  const cases: [string, number, string][] = [
    ["under 1 KB in bytes", 412, "412 B"],
    ["nothing is 0 B", 0, "0 B"],
    ["1024 bytes are 1.0 KB", 1024, "1.0 KB"],
    ["one decimal under 10", 6349, "6.2 KB"],
    ["whole from 10", 18_432, "18 KB"],
    ["16,044 bytes round to 16 KB", 16_044, "16 KB"],
    ["MB past 1024 KB", 3_250_586, "3.1 MB"],
    ["a 10 min wav", 9_600_044, "9.2 MB"],
    ["GB past 1024 MB", 2 * 1024 ** 3, "2.0 GB"],
  ];
  for (const [name, bytes, want] of cases) {
    test(name, () => {
      expect(sizeText(bytes)).toBe(want);
    });
  }
});

describe("scaleText", () => {
  const cases: [string, number, string][] = [
    ["a whole scale", 36, "×36"],
    ["drawn as it is", 1, "×1"],
    ["shrunk: two decimals at most", 0.5, "×0.5"],
    ["shrunk by a long fraction", 1000 / 1536, "×0.65"],
  ];
  for (const [name, k, want] of cases) {
    test(name, () => {
      expect(scaleText(k)).toBe(want);
    });
  }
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
