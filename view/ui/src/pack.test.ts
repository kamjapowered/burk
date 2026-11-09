// the pack page's url: /p/<key>, the key one escaped path segment.
import { describe, expect, test } from "bun:test";
import { keyOfPackPath, packPath } from "./pack";

describe("the pack page's url", () => {
  test("packPath is /p/ and the key escaped by encodeURIComponent", () => {
    expect(packPath("assets/kenney.zip")).toBe("/p/assets%2Fkenney.zip");
  });

  const keys: [string, string][] = [
    ["a top-level zip", "assets/kenney.zip"],
    ["a folder", "assets/sounds"],
    ["a nested key with spaces and a cp437 character", "assets/town pack.zip!/Extras (15ü).zip"],
    ["a zip nested twice", "assets/a.zip!/b/c.zip!/d.zip"],
    ["url syntax in a key", "assets/odd #1?x=%&y.zip"],
  ];
  for (const [name, key] of keys) {
    test(`a key survives its page url: ${name}`, () => {
      const url = new URL(packPath(key), "http://127.0.0.1:8095");
      expect(url.search).toBe("");
      expect(url.hash).toBe("");
      expect(url.pathname.split("/")).toHaveLength(3);
      expect(keyOfPackPath(url.pathname)).toBe(key);
    });
  }

  test("the asset page's link to its pack is the pack page", () => {
    // detail.ts links /p/${encodeURIComponent(a.pack)} (m12).
    const key = "assets/town pack.zip!/Extras (15ü).zip";
    expect(keyOfPackPath(`/p/${encodeURIComponent(key)}`)).toBe(key);
  });

  test("another page is no pack page", () => {
    for (const path of ["/", "/a/a1b2c3d4e5", "/p/", "/export", "/p"]) expect(keyOfPackPath(path)).toBeNull();
  });
});
