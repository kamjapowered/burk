// the pure part of moving without going back (asset_step.ts): which key
// steps how far, the grid a history entry names, the id an asset url names.
import { describe, expect, test } from "bun:test";
import { assetOfPath, gridOfState, stepBy } from "./asset_step";

describe("stepBy", () => {
  test("← steps back one, → on one, anything else not at all", () => {
    expect([stepBy("ArrowLeft"), stepBy("ArrowRight"), stepBy("ArrowUp"), stepBy("ArrowDown"), stepBy("x")]).toEqual([-1, 1, 0, 0, 0]);
  });
});

describe("gridOfState", () => {
  test("names the grid an asset opened from a grid noted", () => {
    expect(gridOfState({ grid: "/?q=cell" })).toBe("/?q=cell");
  });

  test("names none for a page loaded by url or followed by a link", () => {
    for (const state of [null, undefined, { followed: true }, { grid: 3 }, "x"]) expect(gridOfState(state)).toBe("");
  });
});

describe("assetOfPath", () => {
  test("is the escaped id of an asset page", () => {
    expect(assetOfPath(`/a/${encodeURIComponent("a/b c")}`)).toBe("a/b c");
  });

  test("is empty for any other page, or a stray %", () => {
    for (const path of ["/", "/p/x", "/a/", "/a/x/y", "/a/%"]) expect(assetOfPath(path)).toBe("");
  });
});
