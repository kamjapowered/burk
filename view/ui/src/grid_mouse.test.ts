// the grid's mouse, against the fake document (testdata/fake_document.ts):
// a double click opens a slot, a plain click only selects it, and a slot
// is a link the browser opens in a new tab on ctrl, cmd or middle click.
// tiles are 100 wide, 120 tall, 10 apart; a view 450 wide holds 4 columns.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { createGrid, type Grid, type Tiles } from "./grid";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

const tiles: Tiles = { width: 100, height: 120, gap: 10 };

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function hit(i: number): Asset {
  return { id: `id ${i}/x`, kind: "image", pack: "assets/tiles.zip", pack_name: "tiles", path: `Cells/cell_${i}.png`, size: 1 };
}

function shown(open: (a: Asset) => void = () => {}): Grid {
  const g = createGrid({ open, tiles, overscan: 1, ahead: 2 });
  g.show({ total: 8, counts: {}, hits: Array.from({ length: 8 }, (_, i) => hit(i)) }, () => Promise.reject(new Error("no page should be fetched")));
  void g.update({ scrollTop: 0, width: 450, height: 260 });
  return g;
}

function tile(g: Grid, index: number): FakeElement {
  const found = elements(fake(g.element)).filter((e) => classes(e).includes("tile") && e.getAttribute("data-index") === String(index));
  expect(found).toHaveLength(1);
  return found[0];
}

describe("a double click opens a slot", () => {
  test("a double click on a tile opens its asset, and selects it", () => {
    const opened: string[] = [];
    const g = shown((a) => opened.push(a.id));
    fire(tile(g, 3), "dblclick");
    expect(opened).toEqual(["id 3/x"]);
    expect(g.selected).toBe(3);
  });

  test("a double click on something inside a tile opens the tile", () => {
    const opened: string[] = [];
    const g = shown((a) => opened.push(a.id));
    fire(elements(tile(g, 5)).slice(1)[0], "dblclick");
    expect(opened).toEqual(["id 5/x"]);
  });

  test("a single click opens nothing", () => {
    const opened: string[] = [];
    const g = shown((a) => opened.push(a.id));
    fire(tile(g, 2), "click");
    expect(opened).toEqual([]);
  });
});

describe("a slot is a link to its asset page", () => {
  test("every drawn tile is an a whose href is /a/<id>, the id escaped", () => {
    const g = shown();
    for (let i = 0; i < 8; i++) {
      const el = tile(g, i);
      expect(el.tagName).toBe("a");
      expect(el.getAttribute("href")).toBe(`/a/${encodeURIComponent(`id ${i}/x`)}`);
    }
  });

  test("a plain click selects and keeps the page: the link is not followed", () => {
    const g = shown();
    const e = fire(tile(g, 4), "click", { button: 0 });
    expect(e.defaultPrevented).toBe(true);
    expect(g.selected).toBe(4);
  });

  test("a ctrl or cmd click is left to the browser: a new tab", () => {
    const g = shown();
    expect(fire(tile(g, 1), "click", { button: 0, ctrlKey: true }).defaultPrevented).toBe(false);
    expect(fire(tile(g, 2), "click", { button: 0, metaKey: true }).defaultPrevented).toBe(false);
  });

  test("a middle click is left to the browser: a new tab", () => {
    const g = shown();
    expect(fire(tile(g, 1), "auxclick", { button: 1 }).defaultPrevented).toBe(false);
  });
});
