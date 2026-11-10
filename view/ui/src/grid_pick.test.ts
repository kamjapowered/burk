// picking many: shift-click and shift-arrows pick a range of slots, from
// the anchor (the last plain selection) to the selected slot, the one the
// keys act on. every picked slot is .selected; a plain click, a plain
// arrow, a pick by id or escape collapse the range to one. against the
// fake document; tiles are 100 wide, 120 tall, 10 apart, so a view 450
// wide holds 4 columns and a row is 130 px.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { createGrid, type Grid } from "./grid";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function hit(i: number): Asset {
  return { id: `id${i}`, kind: "image", pack: "assets/tiles.zip", pack_name: "tiles", path: `cell_${i}.png`, size: 1 };
}

interface Shown {
  g: Grid;
  opened: string[];
  heard: string[][]; // each picked the grid called out, as ids
}

// shown is a grid of n hits, all loaded, in a view height tall.
function shown(n = 12, height = 400, held = new Set<string>()): Shown {
  const opened: string[] = [];
  const heard: string[][] = [];
  const g = createGrid({
    open: (a) => opened.push(a.id),
    picked: (as) => heard.push(as.map((a) => a.id)),
    inBag: (id) => held.has(id),
    tiles: { width: 100, height: 120, gap: 10 },
    overscan: 1,
    ahead: 2,
  });
  g.show({ total: n, counts: {}, hits: Array.from({ length: n }, (_, i) => hit(i)) }, () => Promise.reject(new Error("no page should be fetched")));
  void g.update({ scrollTop: 0, width: 450, height });
  return { g, opened, heard };
}

function tile(g: Grid, index: number): FakeElement {
  const found = elements(fake(g.element)).filter((e) => classes(e).includes("tile") && e.getAttribute("data-index") === String(index));
  expect(found).toHaveLength(1);
  return found[0];
}

// selectedTiles are the drawn tiles marked selected, by index.
function selectedTiles(g: Grid): number[] {
  return elements(fake(g.element))
    .filter((e) => classes(e).includes("tile") && classes(e).includes("selected"))
    .map((e) => Number(e.getAttribute("data-index")))
    .sort((a, b) => a - b);
}

const ids = (g: Grid) => g.picked.map((a) => a.id);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => `id${from + k}`);
const shift = { button: 0, shiftKey: true };

describe("shift-click picks a range", () => {
  test("from the last plain selection to the slot shift-clicked, which is selected", () => {
    const { g } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    fire(tile(g, 4), "click", shift);
    expect(ids(g)).toEqual(range(1, 4));
    expect(g.selected).toBe(4);
    expect(g.selectedAsset?.id).toBe("id4");
  });

  test("backwards too: the range runs from the slot to the anchor, in the grid's order", () => {
    const { g } = shown();
    fire(tile(g, 5), "click", { button: 0 });
    fire(tile(g, 2), "click", shift);
    expect(ids(g)).toEqual(range(2, 5));
    expect(g.selected).toBe(2);
  });

  test("every picked slot is .selected and aria-selected, the others not", () => {
    const { g } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    fire(tile(g, 3), "click", shift);
    expect(selectedTiles(g)).toEqual([1, 2, 3]);
    for (let i = 0; i < 12; i++) expect(tile(g, i).getAttribute("aria-selected")).toBe(i >= 1 && i <= 3 ? "true" : "false");
  });

  test("a second shift-click ranges again from the same anchor", () => {
    const { g } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    fire(tile(g, 6), "click", shift);
    fire(tile(g, 3), "click", shift);
    expect(ids(g)).toEqual(range(1, 3));
    expect(selectedTiles(g)).toEqual([1, 2, 3]);
  });

  test("with nothing selected, a shift-click picks that slot alone", () => {
    const { g } = shown();
    fire(tile(g, 2), "click", shift);
    expect(ids(g)).toEqual(["id2"]);
    expect(g.selected).toBe(2);
  });

  test("a shift-click is the grid's: the link is not followed, nothing opens", () => {
    const { g, opened } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    expect(fire(tile(g, 3), "click", shift).defaultPrevented).toBe(true);
    expect(opened).toEqual([]);
  });

  test("a shift double click picks as a shift-click does and opens nothing", () => {
    const { g, opened } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    fire(tile(g, 3), "click", shift);
    fire(tile(g, 3), "click", shift);
    fire(tile(g, 3), "dblclick", shift);
    expect(opened).toEqual([]);
    expect(ids(g)).toEqual(range(1, 3));
  });

  test("an alt click stays the browser's: it picks nothing", () => {
    const { g } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    expect(fire(tile(g, 3), "click", { button: 0, altKey: true }).defaultPrevented).toBe(false);
    expect(ids(g)).toEqual(["id1"]);
  });

  test("extend picks as a shift-click does", () => {
    const { g } = shown();
    g.select(2);
    g.extend(5);
    expect(ids(g)).toEqual(range(2, 5));
    expect(g.selected).toBe(5);
  });
});

describe("shift-arrows pick a range", () => {
  test("shift and → twice pick from the selected slot two on", () => {
    const { g } = shown();
    g.select(1);
    expect(g.key("ArrowRight", true)).toBe(true);
    g.key("ArrowRight", true);
    expect(ids(g)).toEqual(range(1, 3));
    expect(g.selected).toBe(3);
  });

  test("shift and ↓ pick a row on, every slot between in the grid's order", () => {
    const { g } = shown();
    g.select(1);
    g.key("ArrowDown", true);
    expect(ids(g)).toEqual(range(1, 5));
  });

  test("shift and an arrow back toward the anchor shrinks the range, then turns it", () => {
    const { g } = shown();
    g.select(4);
    g.key("ArrowRight", true);
    g.key("ArrowLeft", true);
    expect(ids(g)).toEqual(["id4"]);
    g.key("ArrowLeft", true);
    expect(ids(g)).toEqual(range(3, 4));
    expect(g.selected).toBe(3);
  });

  test("with nothing selected, shift and an arrow select the first slot alone", () => {
    const { g } = shown();
    g.key("ArrowRight", true);
    expect(ids(g)).toEqual(["id0"]);
  });

  test("a shift-arrow after a shift-click goes on from its slot, the anchor kept", () => {
    const { g } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    fire(tile(g, 3), "click", shift);
    g.key("ArrowRight", true);
    expect(ids(g)).toEqual(range(1, 4));
  });

  test("the range is the loaded hits': shift and → on the last slot stays there", () => {
    const { g } = shown(6);
    g.select(4);
    g.key("ArrowRight", true);
    g.key("ArrowRight", true);
    expect(ids(g)).toEqual(range(4, 5));
  });
});

describe("one again", () => {
  test("a plain click collapses a range to the slot clicked", () => {
    const { g } = shown();
    fire(tile(g, 1), "click", { button: 0 });
    fire(tile(g, 4), "click", shift);
    fire(tile(g, 4), "click", { button: 0 });
    expect(ids(g)).toEqual(["id4"]);
    expect(selectedTiles(g)).toEqual([4]);
  });

  test("a plain arrow collapses a range, moving on from its selected slot", () => {
    const { g } = shown();
    g.select(1);
    g.key("ArrowRight", true);
    g.key("ArrowRight", true);
    g.key("ArrowRight");
    expect(ids(g)).toEqual(["id4"]);
    expect(selectedTiles(g)).toEqual([4]);
  });

  test("after a collapse, the anchor is the slot it collapsed to", () => {
    const { g } = shown();
    g.select(1);
    g.extend(3);
    g.key("ArrowRight");
    g.key("ArrowRight", true);
    expect(ids(g)).toEqual(range(4, 5));
  });

  test("escape collapses a range to its selected slot, and says it did", () => {
    const { g } = shown();
    g.select(1);
    g.extend(3);
    expect(g.key("Escape")).toBe(true);
    expect(ids(g)).toEqual(["id3"]);
    expect(selectedTiles(g)).toEqual([3]);
  });

  test("escape with one slot selected does nothing, and says so", () => {
    const { g } = shown();
    g.select(2);
    expect(g.key("Escape")).toBe(false);
    expect(ids(g)).toEqual(["id2"]);
  });

  test("a pick by id (a bag slot) collapses a range to that slot", () => {
    const { g } = shown();
    g.select(1);
    g.extend(3);
    expect(g.selectID("id7")).toBe(true);
    expect(ids(g)).toEqual(["id7"]);
  });

  test("a search shown drops the range: nothing picked", () => {
    const { g, heard } = shown();
    g.select(1);
    g.extend(3);
    g.show({ total: 2, counts: {}, hits: [hit(0), hit(1)] }, () => Promise.reject(new Error("no page")));
    expect(ids(g)).toEqual([]);
    expect(heard.at(-1)).toEqual([]);
  });
});

describe("the keys act on the selected slot", () => {
  test("enter with a range opens the selected slot alone: the last one moved to", () => {
    const { g, opened } = shown();
    g.select(1);
    g.extend(3);
    g.key("Enter");
    expect(opened).toEqual(["id3"]);
  });

  test("the selected asset of a range is the one moved to, as space plays", () => {
    const { g } = shown();
    g.select(5);
    g.key("ArrowLeft", true);
    g.key("ArrowLeft", true);
    expect(g.selectedAsset?.id).toBe("id3");
  });
});

describe("the picked as the grid tells and draws them", () => {
  test("each change of the picked is called out with every picked asset, in the grid's order", () => {
    const { g, heard } = shown();
    g.select(2);
    g.key("ArrowRight", true);
    g.extend(0);
    fire(tile(g, 0), "click", { button: 0 });
    expect(heard).toEqual([["id2"], range(2, 3), range(0, 2), ["id0"]]);
  });

  test("the bag's marks drawn again keep every picked slot selected", () => {
    const held = new Set<string>();
    const { g } = shown(12, 400, held);
    g.select(1);
    g.extend(3);
    for (const id of range(1, 3)) held.add(id);
    g.markBag();
    expect(selectedTiles(g)).toEqual([1, 2, 3]);
    const inBag = elements(fake(g.element)).filter((e) => classes(e).includes("tile") && classes(e).includes("in-bag"));
    expect(inBag.map((e) => Number(e.getAttribute("data-index"))).sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });

  test("a picked slot drawn again after a scroll is still selected", async () => {
    // at the top, a view one row tall draws rows 0 and 1: 8 slots of 40.
    const { g } = shown(40, 130);
    g.select(1);
    for (let i = 0; i < 6; i++) g.key("ArrowDown", true);
    expect(ids(g)).toEqual(range(1, 25));
    await g.update({ scrollTop: 0, width: 450, height: 130 });
    expect(selectedTiles(g)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
