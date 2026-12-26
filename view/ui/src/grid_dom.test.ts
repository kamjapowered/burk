// the grid in the dom, against the fake document (testdata/fake_document.ts):
// only the drawn rows' tiles exist, pages are fetched near the loaded end,
// a click selects, the keys move and open. tiles are 100 wide, 120 tall,
// 10 apart; a view 450 wide holds 4 columns, 260 tall 2 rows, and one row
// of overscan is drawn on each side.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset, SearchResult } from "./api";
import { createGrid, renderTile, type Grid, type Tiles } from "./grid";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

const tiles: Tiles = { width: 100, height: 120, gap: 10 };
const view = (scrollTop: number) => ({ scrollTop, width: 450, height: 260 });

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

// hit is the i-th asset of a search named s.
function hit(i: number, s = "a"): Asset {
  return { id: `${s}${i}`, kind: "image", pack: "assets/tiles.zip", pack_name: "tiles", path: `Cells/cell_${i}.png`, size: 1 };
}

// hits are the assets from up to, not including, to.
function hits(from: number, to: number, s = "a"): Asset[] {
  return Array.from({ length: to - from }, (_, k) => hit(from + k, s));
}

function tileEls(g: Grid): FakeElement[] {
  return elements(fake(g.element)).filter((e) => classes(e).includes("tile"));
}

// drawn are the data-index of every tile in the dom, in order.
function drawn(g: Grid): number[] {
  return tileEls(g)
    .map((e) => Number(e.getAttribute("data-index")))
    .sort((a, b) => a - b);
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, k) => from + k);
}

function tile(g: Grid, index: number): FakeElement {
  const found = tileEls(g).filter((e) => e.getAttribute("data-index") === String(index));
  expect(found).toHaveLength(1);
  return found[0];
}

// pages answers next(after) from a list of pages keyed by the cursor that
// asks for each, recording every cursor asked.
function pages(byCursor: Record<string, SearchResult>): { asked: string[]; next: (after: string) => Promise<SearchResult> } {
  const asked: string[] = [];
  return {
    asked,
    next: (after: string) => {
      asked.push(after);
      const p = byCursor[after];
      return p === undefined ? Promise.reject(new Error(`no page after ${after}`)) : Promise.resolve(p);
    },
  };
}

const none = () => Promise.reject(new Error("no page should be fetched"));

function newGrid(open: (a: Asset) => void = () => {}): Grid {
  return createGrid({ open, tiles, overscan: 1, ahead: 2 });
}

describe("only the visible rows are in the dom", () => {
  test("at the top: the rows in view and one more", () => {
    const g = newGrid();
    g.show({ total: 100, counts: {}, hits: hits(0, 100) }, none);
    void g.update(view(0));
    expect(drawn(g)).toEqual(range(0, 12));
  });

  test("scrolled: the rows in view and one on each side, none above or below", async () => {
    const g = newGrid();
    g.show({ total: 100, counts: {}, hits: hits(0, 100) }, none);
    await g.update(view(0));
    await g.update(view(1300));
    expect(drawn(g)).toEqual(range(36, 52));
  });

  test("however far it scrolls, never more tiles than the drawn rows hold", async () => {
    const g = newGrid();
    g.show({ total: 100, counts: {}, hits: hits(0, 100) }, none);
    for (let top = 0; top <= 3300; top += 97) {
      await g.update(view(top));
      const d = drawn(g);
      expect(d.length > 0 && d.length <= 5 * 4).toBe(true);
      expect(new Set(d).size).toBe(d.length);
      expect(d.every((i) => i >= 0 && i < 100)).toBe(true);
    }
  });

  test("each tile carries its hit's id", async () => {
    const g = newGrid();
    g.show({ total: 100, counts: {}, hits: hits(0, 100) }, none);
    await g.update(view(1300));
    expect(drawn(g).length > 0).toBe(true);
    for (const i of drawn(g)) expect(tile(g, i).getAttribute("data-id")).toBe(`a${i}`);
  });

  test("fewer hits than the view holds: one tile each", async () => {
    const g = newGrid();
    g.show({ total: 3, counts: {}, hits: hits(0, 3) }, none);
    await g.update(view(0));
    expect(drawn(g)).toEqual([0, 1, 2]);
  });
});

describe("pages are fetched near the loaded end", () => {
  // 300 matched; 100 loaded are 25 rows of 4.
  const first: SearchResult = { total: 300, counts: {}, hits: hits(0, 100), next: "c1" };

  test("not while the view is far from the loaded end", async () => {
    const g = newGrid();
    const p = pages({});
    g.show(first, p.next);
    await g.update(view(0));
    await g.update(view(1300));
    expect(p.asked).toEqual([]);
    expect(drawn(g).length > 0).toBe(true);
  });

  test("near it: the page after the first page's next, once", async () => {
    const g = newGrid();
    const p = pages({ c1: { total: 300, counts: {}, hits: hits(100, 200), next: "c2" } });
    g.show(first, p.next);
    await g.update(view(21 * 130));
    expect(p.asked).toEqual(["c1"]);
  });

  test("the fetched page's tiles are drawn as the view reaches them", async () => {
    const g = newGrid();
    const p = pages({ c1: { total: 300, counts: {}, hits: hits(100, 200), next: "c2" } });
    g.show(first, p.next);
    await g.update(view(21 * 130));
    await g.update(view(26 * 130));
    expect(drawn(g)).toEqual(range(100, 116));
    expect(tile(g, 104).getAttribute("data-id")).toBe("a104");
  });

  test("each page asks with the next of the page before", async () => {
    const g = newGrid();
    const p = pages({
      c1: { total: 300, counts: {}, hits: hits(100, 200), next: "c2" },
      c2: { total: 300, counts: {}, hits: hits(200, 300) },
    });
    g.show(first, p.next);
    await g.update(view(21 * 130));
    await g.update(view(46 * 130));
    await g.update(view(73 * 130));
    expect(p.asked).toEqual(["c1", "c2"]);
    expect(drawn(g).at(-1)).toBe(299);
  });

  test("two updates at once fetch one page", async () => {
    const g = newGrid();
    const p = pages({ c1: { total: 300, counts: {}, hits: hits(100, 200), next: "c2" } });
    g.show(first, p.next);
    await Promise.all([g.update(view(21 * 130)), g.update(view(22 * 130))]);
    expect(p.asked).toEqual(["c1"]);
  });

  test("the last page fetches nothing, scrolled to the end", async () => {
    const g = newGrid();
    const p = pages({});
    g.show({ total: 100, counts: {}, hits: hits(0, 100) }, p.next);
    await g.update(view(24 * 130));
    expect(p.asked).toEqual([]);
    expect(drawn(g).at(-1)).toBe(99);
  });
});

describe("show starts over", () => {
  test("the old search's tiles and selection are gone", async () => {
    const g = newGrid();
    g.show({ total: 100, counts: {}, hits: hits(0, 100) }, none);
    await g.update(view(0));
    g.select(3);
    g.show({ total: 5, counts: {}, hits: hits(0, 5, "b") }, none);
    await g.update(view(0));
    expect(g.selected).toBe(-1);
    expect(tileEls(g).map((e) => e.getAttribute("data-id"))).toEqual(["b0", "b1", "b2", "b3", "b4"]);
  });

  test("a page fetched for the old search is dropped when it lands", async () => {
    const g = newGrid();
    let land: (p: SearchResult) => void = () => {};
    const late = new Promise<SearchResult>((resolve) => {
      land = resolve;
    });
    g.show({ total: 300, counts: {}, hits: hits(0, 100), next: "c1" }, () => late);
    const fetching = g.update(view(21 * 130));
    g.show({ total: 5, counts: {}, hits: hits(0, 5, "b") }, none);
    land({ total: 300, counts: {}, hits: hits(100, 200), next: "c2" });
    await fetching;
    await g.update(view(0));
    expect(tileEls(g).map((e) => e.getAttribute("data-id"))).toEqual(["b0", "b1", "b2", "b3", "b4"]);
  });
});

describe("selection and the keys", () => {
  function shown(open: (a: Asset) => void = () => {}): Grid {
    const g = newGrid(open);
    g.show({ total: 100, counts: {}, hits: hits(0, 100) }, none);
    void g.update(view(0));
    return g;
  }

  function selectedEls(g: Grid): number[] {
    return tileEls(g)
      .filter((e) => classes(e).includes("selected"))
      .map((e) => Number(e.getAttribute("data-index")));
  }

  test("nothing is selected at first", () => {
    const g = shown();
    expect(g.selected).toBe(-1);
    expect(selectedEls(g)).toEqual([]);
  });

  test("a click on a tile selects it, and only it", () => {
    const g = shown();
    fire(tile(g, 5), "click");
    expect(g.selected).toBe(5);
    expect(selectedEls(g)).toEqual([5]);
    expect(tile(g, 5).getAttribute("aria-selected")).toBe("true");
    fire(tile(g, 2), "click");
    expect(selectedEls(g)).toEqual([2]);
    expect(tile(g, 5).getAttribute("aria-selected")).not.toBe("true");
  });

  test("a click on something inside a tile selects the tile", () => {
    const g = shown();
    const inner = elements(tile(g, 6)).slice(1);
    expect(inner.length > 0).toBe(true);
    fire(inner[0], "click");
    expect(g.selected).toBe(6);
  });

  test("the arrows move the selection by tiles and rows", () => {
    const g = shown();
    g.select(0);
    expect(g.key("ArrowRight")).toBe(true);
    expect(g.selected).toBe(1);
    expect(g.key("ArrowDown")).toBe(true);
    expect(g.selected).toBe(5);
    expect(g.key("ArrowLeft")).toBe(true);
    expect(g.key("ArrowUp")).toBe(true);
    expect(g.selected).toBe(0);
    expect(selectedEls(g)).toEqual([0]);
  });

  test("an arrow with nothing selected selects the first tile", () => {
    const g = shown();
    expect(g.key("ArrowDown")).toBe(true);
    expect(g.selected).toBe(0);
  });

  test("an arrow past the view scrolls to show the selection", () => {
    const g = shown();
    g.select(4);
    g.key("ArrowDown");
    expect(g.selected).toBe(8);
    expect(fake(g.element).scrollTop).toBe(380 - 260);
  });

  test("enter opens the selected tile's asset", () => {
    const opened: Asset[] = [];
    const g = shown((a) => opened.push(a));
    g.select(7);
    expect(g.key("Enter")).toBe(true);
    expect(opened.map((a) => a.id)).toEqual(["a7"]);
  });

  test("enter with nothing selected opens nothing", () => {
    const opened: Asset[] = [];
    const g = shown((a) => opened.push(a));
    expect(g.key("Enter")).toBe(false);
    expect(opened).toEqual([]);
  });

  test("another key is not the grid's", () => {
    const g = shown();
    g.select(3);
    expect(g.key("x")).toBe(false);
    expect(g.key("a")).toBe(false);
    expect(g.selected).toBe(3);
  });

  test("a selection scrolled out and back is still drawn selected", async () => {
    const g = shown();
    fire(tile(g, 2), "click");
    await g.update(view(1300));
    await g.update(view(0));
    expect(selectedEls(g)).toEqual([2]);
  });
});

describe("renderTile", () => {
  const door: Asset = { id: "a1b2c3d4e5", kind: "image", pack: "assets/kenney.zip", path: "Sprites/door_open.png", size: 120, width: 8, height: 8 };
  const step: Asset = { id: "f6g7h8j9k0", kind: "audio", pack: "assets/kenney.zip", path: "Audio/footstep.ogg", size: 900, duration_ms: 500 };
  const font: Asset = { id: "ffffffffff", kind: "font", pack: "assets/kenney.zip", path: "Fonts/blocky.ttf", size: 10 };
  const glb: Asset = { id: "0000000000", kind: "model", pack: "assets/psx.zip", path: "Models/tree.glb", size: 10 };

  function name(el: FakeElement): string {
    const found = elements(el).filter((e) => classes(e).includes("name"));
    expect(found).toHaveLength(1);
    return found[0].textContent;
  }

  test("an a.tile linking to its asset page, carrying its id and index", () => {
    const el = fake(renderTile(door, 41));
    expect(el.tagName).toBe("a");
    expect(el.getAttribute("href")).toBe(`/a/${door.id}`);
    expect(classes(el).includes("tile")).toBe(true);
    expect(el.getAttribute("data-id")).toBe(door.id);
    expect(el.getAttribute("data-index")).toBe("41");
  });

  test("its name is the file's, without its folders", () => {
    expect(name(fake(renderTile(door, 0)))).toBe("door_open.png");
    expect(name(fake(renderTile(glb, 0)))).toBe("tree.glb");
  });

  test("an image shows its thumbnail, from /thumb, never /raw", () => {
    const vector: Asset = { ...door, id: "v1v2v3v4v5", path: "Vector/door.svg", width: 4096, height: 4096 };
    const sky: Asset = { ...door, id: "s1s2s3s4s5", path: "Textures/sky.png", width: 2048, height: 1024 };
    for (const a of [door, vector, sky]) {
      const imgs = elements(fake(renderTile(a, 0))).filter((e) => e.tagName === "img");
      expect(imgs).toHaveLength(1);
      expect(imgs[0].getAttribute("src")).toBe(`/thumb/${a.id}`);
    }
  });

  test("an audio shows its duration and no image", () => {
    const el = fake(renderTile(step, 0));
    expect(el.textContent.includes("0.5 s")).toBe(true);
    expect(elements(el).some((e) => e.tagName === "img")).toBe(false);
  });

  test("a font shows Aa", () => {
    expect(fake(renderTile(font, 0)).textContent.includes("Aa")).toBe(true);
  });

  test("anything else shows its extension", () => {
    const gltf: Asset = { ...glb, path: "Models/tree.gltf" };
    expect(fake(renderTile(gltf, 0)).textContent.includes("gltf")).toBe(true);
    const pkg: Asset = { ...glb, kind: "archive", path: "Unity/kit.unitypackage" };
    expect(fake(renderTile(pkg, 0)).textContent.includes("unitypackage")).toBe(true);
  });

  test("a name is text, never html", () => {
    const evil: Asset = { ...glb, path: `Models/<img src=x onerror="alert(1)">.gltf` };
    const el = fake(renderTile(evil, 0));
    expect(name(el)).toBe(`<img src=x onerror="alert(1)">.gltf`);
    expect(elements(el).some((e) => e.tagName === "img")).toBe(false);
  });
});

test("a retained model tile asks for its missing thumbnail after the grid returns", async () => {
  const asked: string[] = [];
  const g = createGrid({ open: () => undefined, tiles, thumbs: { make: async (a) => { asked.push(a.id); return false; }, keep: async () => undefined } });
  const host = fakeDocument.createElement("main");
  host.appendChild(fake(g.element));
  const model: Asset = { id: "model", kind: "model", path: "model.glb", pack: "p", size: 1 };
  g.show({ total: 1, counts: {}, hits: [model] }, none);
  await g.update(view(0));
  const kept = tile(g, 0);
  const face = fake(kept.childNodes[0]);
  face.replaceChildren(".glb");
  g.element.remove();
  host.appendChild(fake(g.element));
  await g.update(view(0));
  expect(tile(g, 0)).toBe(kept);
  expect(asked).toEqual(["model"]);
});
