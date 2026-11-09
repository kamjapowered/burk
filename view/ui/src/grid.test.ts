// the grid's arithmetic: pure, on tiles 100 wide, 120 tall, 10 apart, so a
// column is 110 px and a row 130 px.
import { describe, expect, test } from "bun:test";
import {
  AHEAD,
  OVERSCAN,
  TILES,
  columnsFor,
  durationText,
  moveSelection,
  needsPage,
  rowCount,
  scrollToShow,
  tileAt,
  totalHeight,
  visibleRows,
  type Tiles,
} from "./grid";

const t: Tiles = { width: 100, height: 120, gap: 10 };

describe("the tiles", () => {
  test("a tile is 128 px wide and 160 tall with its name, as design/ui.md says", () => {
    expect(TILES.width).toBe(128);
    expect(TILES.height).toBe(160);
    expect(TILES.gap >= 0).toBe(true);
  });

  test("some rows are drawn beyond the view, and pages fetched ahead of it", () => {
    expect(OVERSCAN >= 1).toBe(true);
    expect(AHEAD >= 1).toBe(true);
  });
});

describe("columnsFor", () => {
  const cases: [string, number, number][] = [
    ["as many tiles and gaps as fit the width", 1000, 9],
    ["two tiles and the one gap between them fit exactly", 210, 2],
    ["a pixel short of two is one", 209, 1],
    ["never fewer than one, however narrow", 50, 1],
    ["never fewer than one, at no width", 0, 1],
  ];
  for (const [name, width, want] of cases) {
    test(name, () => expect(columnsFor(width, t)).toBe(want));
  }
});

describe("rowCount and totalHeight", () => {
  test("no tiles is no rows and no height", () => {
    expect(rowCount(0, 9)).toBe(0);
    expect(totalHeight(0, 9, t)).toBe(0);
  });

  test("a full row is one row", () => {
    expect(rowCount(9, 9)).toBe(1);
  });

  test("a tile past a full row starts another", () => {
    expect(rowCount(10, 9)).toBe(2);
    expect(rowCount(18, 9)).toBe(2);
  });

  test("the height is every row, each a tile and a gap", () => {
    expect(totalHeight(10, 9, t)).toBe(260);
    expect(totalHeight(10_000, 9, t)).toBe(1112 * 130);
  });
});

describe("visibleRows", () => {
  test("from the top, the rows the view shows any part of", () => {
    expect(visibleRows(0, 300, 100, t, 0)).toEqual({ first: 0, end: 3 });
  });

  test("a row the view ends exactly before is not shown", () => {
    expect(visibleRows(130, 130, 100, t, 0)).toEqual({ first: 1, end: 2 });
  });

  test("overscan adds rows on both sides", () => {
    expect(visibleRows(1300, 300, 100, t, 2)).toEqual({ first: 8, end: 15 });
  });

  test("overscan stops at the first row", () => {
    expect(visibleRows(0, 300, 100, t, 2)).toEqual({ first: 0, end: 5 });
  });

  test("overscan stops at the last row", () => {
    expect(visibleRows(1300, 300, 12, t, 2)).toEqual({ first: 8, end: 12 });
  });

  test("no rows, none shown", () => {
    expect(visibleRows(0, 300, 0, t, 2)).toEqual({ first: 0, end: 0 });
  });

  test("scrolled past the last row, none past it are shown", () => {
    const r = visibleRows(5000, 300, 3, t, 2);
    expect(r.end).toBe(3);
    expect(r.first <= r.end).toBe(true);
  });
});

describe("tileAt", () => {
  const cases: [string, number, number, { x: number; y: number }][] = [
    ["the first tile is at the corner", 0, 9, { x: 0, y: 0 }],
    ["the next is a tile and a gap across", 1, 9, { x: 110, y: 0 }],
    ["a tile past a full row starts the next row", 9, 9, { x: 0, y: 130 }],
    ["any tile is its column across and its row down", 13, 9, { x: 440, y: 130 }],
  ];
  for (const [name, index, columns, want] of cases) {
    test(name, () => expect(tileAt(index, columns, t)).toEqual(want));
  }
});

describe("needsPage", () => {
  // 10 columns, 100 tiles loaded: 10 rows.
  test("not while the drawn rows and those ahead stay short of the loaded end", () => {
    expect(needsPage({ first: 0, end: 5 }, 10, 100, 1000, 2)).toBe(false);
  });

  test("once the drawn rows and those ahead reach the loaded end", () => {
    expect(needsPage({ first: 5, end: 8 }, 10, 100, 1000, 2)).toBe(true);
  });

  test("once they pass it", () => {
    expect(needsPage({ first: 5, end: 9 }, 10, 100, 1000, 2)).toBe(true);
  });

  test("never when every match is loaded", () => {
    expect(needsPage({ first: 8, end: 10 }, 10, 100, 100, 2)).toBe(false);
  });

  test("never for a search that matched nothing", () => {
    expect(needsPage({ first: 0, end: 0 }, 10, 0, 0, 2)).toBe(false);
  });
});

describe("moveSelection", () => {
  // 4 columns, 10 tiles: rows 0–3, 4–7, 8–9.
  const cases: [string, number, string, number][] = [
    ["ArrowRight moves one tile on", 5, "ArrowRight", 6],
    ["ArrowRight at a row's end goes to the next row's start", 3, "ArrowRight", 4],
    ["ArrowRight at the last tile stays", 9, "ArrowRight", 9],
    ["ArrowLeft moves one tile back", 6, "ArrowLeft", 5],
    ["ArrowLeft at a row's start goes to the row above's end", 4, "ArrowLeft", 3],
    ["ArrowLeft at the first tile stays", 0, "ArrowLeft", 0],
    ["ArrowDown moves one row down", 1, "ArrowDown", 5],
    ["ArrowDown into a short last row", 5, "ArrowDown", 9],
    ["ArrowDown stays when the row below has no tile there", 6, "ArrowDown", 6],
    ["ArrowDown on the last row stays", 9, "ArrowDown", 9],
    ["ArrowUp moves one row up", 5, "ArrowUp", 1],
    ["ArrowUp on the first row stays", 2, "ArrowUp", 2],
    ["with nothing selected, ArrowRight selects the first tile", -1, "ArrowRight", 0],
    ["with nothing selected, ArrowDown selects the first tile", -1, "ArrowDown", 0],
    ["with nothing selected, ArrowUp selects the first tile", -1, "ArrowUp", 0],
    ["with nothing selected, ArrowLeft selects the first tile", -1, "ArrowLeft", 0],
    ["another key leaves it", 5, "x", 5],
    ["Enter leaves it", 5, "Enter", 5],
  ];
  for (const [name, index, key, want] of cases) {
    test(name, () => expect(moveSelection(index, key, 4, 10)).toBe(want));
  }

  test("no tiles: nothing to select", () => {
    expect(moveSelection(-1, "ArrowRight", 4, 0)).toBe(-1);
  });
});

describe("scrollToShow", () => {
  // 4 columns; the tile at 9 is on row 2: from 260 to 380.
  test("a tile already in view leaves the scroll", () => {
    expect(scrollToShow(0, 4, 0, 300, t)).toBe(0);
    expect(scrollToShow(9, 4, 200, 300, t)).toBe(200);
  });

  test("a tile below the view scrolls just enough to show its bottom", () => {
    expect(scrollToShow(9, 4, 0, 300, t)).toBe(80);
  });

  test("a tile above the view scrolls up to its top", () => {
    expect(scrollToShow(0, 4, 200, 300, t)).toBe(0);
  });

  test("a tile cut by the view's top scrolls up to its top", () => {
    expect(scrollToShow(5, 4, 200, 300, t)).toBe(130);
  });
});

describe("durationText", () => {
  const cases: [string, number, string][] = [
    ["under a second, tenths", 500, "0.5 s"],
    ["nothing is 0.0 s", 0, "0.0 s"],
    ["under a minute, seconds and a tenth", 12_000, "12.0 s"],
    ["just under a minute", 59_900, "59.9 s"],
    ["from a minute on, m:ss", 65_000, "1:05"],
    ["ten minutes", 600_000, "10:00"],
  ];
  for (const [name, ms, want] of cases) {
    test(name, () => expect(durationText(ms)).toBe(want));
  }
});
