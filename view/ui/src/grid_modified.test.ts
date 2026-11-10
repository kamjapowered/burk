// a modified double click on a slot is the browser's, as a modified click
// is (decisions/0020): the grid opens nothing and selects nothing.
import { afterEach, beforeEach, expect, test } from "bun:test";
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

function shown(opened: string[]): Grid {
  const g = createGrid({ open: (a) => opened.push(a.id), tiles: { width: 100, height: 120, gap: 10 }, overscan: 1, ahead: 2 });
  g.show({ total: 4, counts: {}, hits: [0, 1, 2, 3].map(hit) }, () => Promise.reject(new Error("no page should be fetched")));
  void g.update({ scrollTop: 0, width: 450, height: 260 });
  return g;
}

function tile(g: Grid, index: number): FakeElement {
  const found = elements(fake(g.element)).filter((e) => classes(e).includes("tile") && e.getAttribute("data-index") === String(index));
  expect(found).toHaveLength(1);
  return found[0];
}

const cases: [string, { ctrlKey?: boolean; metaKey?: boolean; button?: number }][] = [
  ["ctrl", { ctrlKey: true }],
  ["cmd", { metaKey: true }],
  ["a button but the primary", { button: 1 }],
];

for (const [name, extra] of cases) {
  test(`a double click with ${name} opens nothing and selects nothing`, () => {
    const opened: string[] = [];
    const g = shown(opened);
    fire(tile(g, 2), "dblclick", extra);
    expect(opened).toEqual([]);
    expect(g.selected).toBe(-1);
  });
}

test("a plain double click still opens", () => {
  const opened: string[] = [];
  const g = shown(opened);
  fire(tile(g, 1), "dblclick", { button: 0 });
  expect(opened).toEqual(["id1"]);
});
