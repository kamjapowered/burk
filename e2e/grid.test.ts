// the grid in a real browser (decisions/0009), on harness.ts's served root
// (gen's grid.zip: 10,000 "cell" assets), driven by grid_drive.ts. run by
// just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Chipped, Face, Keyed, Packed, Report, Scrolled, Thumbed } from "./grid_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = drive<Report>(served, "grid_drive.ts", name, name);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

test("10k assets scroll to the end with under 500 tiles in the dom", () => {
  const r = scenario<Scrolled>("scroll");
  expect(r.count.includes("10000") || r.count.includes("10,000")).toBe(true);
  expect(r.reachedEnd).toBe(true);
  expect(r.maxTiles > 0).toBe(true);
  expect(r.maxTiles < 500).toBe(true);
  expect(r.clashes).toEqual([]);
}, 60_000);

test("a kind tab filters the grid, keeps it in the url, and the all tab clears it", () => {
  const r = scenario<Chipped>("chips");
  expect(new URLSearchParams(r.audioURL).get("kind")).toBe("audio");
  expect(new URLSearchParams(r.audioURL).get("q")).toBe("cell");
  expect(r.audioPressed).toEqual(["audio"]);
  expect(r.audioNames.length > 0).toBe(true);
  expect(r.audioNames.every((n) => n.endsWith(".wav"))).toBe(true);
  expect(new URLSearchParams(r.againURL).get("kind")).toBeNull();
}, 30_000);

test("a url with a kind loads with its tab selected and its words in the bar", () => {
  const r = scenario<Chipped>("chips");
  expect(r.loadedPressed).toEqual(["font"]);
  expect(r.loadedWords).toBe("cell");
}, 30_000);

test("the pack filter lists every pack and filters the grid to one", () => {
  const r = scenario<Packed>("pack");
  expect(r.options[0]).toBe("");
  for (const key of ["assets/grid.zip", "assets/kenney.zip", "assets/kenney.zip!/Nested/extra.zip", "assets/sounds"]) {
    expect(r.options.includes(key)).toBe(true);
  }
  expect(new URLSearchParams(r.filteredURL).get("pack")).toBe("assets/sounds");
  expect(r.filteredNames).toEqual(["rain.wav"]);
}, 30_000);

test("the keyboard: a click selects, arrows move, / focuses search, enter opens, escape goes back", () => {
  const r = scenario<Keyed>("keys");
  expect(r.clicked).toBe("0");
  expect(r.right).toBe("1");
  expect(Number(r.down) > 1).toBe(true);
  expect(r.downBox.x).toBe(r.rightBox.x);
  expect(r.downBox.y > r.rightBox.y).toBe(true);
  expect(r.slashFocused).toBe(true);
  expect(r.slashWords).toBe("cell");
  expect(r.openedID).not.toBe("");
  expect(r.openedPath).toBe(`/a/${r.openedID}`);
  expect(r.backPath).toBe("/");
  expect(new URLSearchParams(r.backSearch).get("q")).toBe("cell");
  expect(r.backTiles > 0).toBe(true);
}, 30_000);

test("the grid's image tiles load from /thumb: large images scaled to 256, small ones as they are", () => {
  const r = scenario<Thumbed>("thumbs");
  const size = (faces: Face[], name: string) => {
    const f = faces.find((x) => x.name === name);
    return f === undefined ? "missing" : `${f.width}x${f.height}`;
  };
  for (const faces of [r.stone, r.door, r.cell]) {
    expect(faces.length > 0).toBe(true);
    for (const f of faces) {
      expect(f.src.startsWith("/thumb/")).toBe(true);
      expect(f.loaded).toBe(true);
    }
  }
  expect(size(r.stone, "stone_big.png")).toBe("256x192");
  expect(size(r.stone, "stone_wide.jpg")).toBe("256x171");
  expect(size(r.door, "door_open.png")).toBe("16x16");
  expect(size(r.door, "door.svg")).toBe("16x16");
  expect(r.cell.every((f) => f.width === 8 && f.height === 8)).toBe(true);
  expect(r.raw).toEqual([]);
  expect(r.failed).toEqual([]);
}, 30_000);
