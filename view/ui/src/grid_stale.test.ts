// the grid when the index changes under its pages: the server answers a
// stale cursor (409, api.ts's StaleCursor) and the grid starts over from
// the first page. tiles are 100 wide, 120 tall, 10 apart; a view 450 wide
// holds 4 columns, 260 tall 2 rows.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { StaleCursor, type Asset, type SearchResult } from "./api";
import { createGrid, type Grid } from "./grid";
import { classes, elements, fake, fakeDocument } from "../testdata/fake_document";

const view = (scrollTop: number) => ({ scrollTop, width: 450, height: 260 });

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function hits(from: number, to: number, s: string): Asset[] {
  return Array.from({ length: to - from }, (_, k) => ({ id: `${s}${from + k}`, kind: "image", pack: "assets/tiles.zip", path: `c_${from + k}.png`, size: 1 }));
}

// ids are the data-id of every tile in the dom, by data-index.
function ids(g: Grid): string[] {
  return elements(fake(g.element))
    .filter((e) => classes(e).includes("tile"))
    .sort((a, b) => Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index")))
    .map((e) => e.getAttribute("data-id") ?? "");
}

// a first page of 100 of 300 "a" hits; its next, c1, is stale, and the
// first page asked again ("") is 100 of 305 "b" hits, then d1 the next 100.
function staleSearch(): { asked: string[]; next: (after: string) => Promise<SearchResult>; first: SearchResult } {
  const asked: string[] = [];
  const answers: Record<string, () => Promise<SearchResult>> = {
    c1: () => Promise.reject(new StaleCursor("after c1: stale cursor")),
    "": () => Promise.resolve({ total: 305, counts: {}, hits: hits(0, 100, "b"), next: "d1" }),
    d1: () => Promise.resolve({ total: 305, counts: {}, hits: hits(100, 200, "b"), next: "d2" }),
  };
  return {
    asked,
    first: { total: 300, counts: {}, hits: hits(0, 100, "a"), next: "c1" },
    next: (after) => {
      asked.push(after);
      const answer = answers[after];
      return answer === undefined ? Promise.reject(new Error(`no page after ${after}`)) : answer();
    },
  };
}

describe("a stale cursor", () => {
  test("starts the search over from its first page, then pages on from there", async () => {
    const s = staleSearch();
    const counted: number[] = [];
    const g = createGrid({ open: () => {}, tiles: { width: 100, height: 120, gap: 10 }, overscan: 1, ahead: 2, counted: (n) => counted.push(n) });
    g.show(s.first, s.next);
    await g.update(view(21 * 130));
    expect(s.asked).toEqual(["c1", "", "d1"]);
    expect(ids(g).length > 0).toBe(true);
    expect(ids(g).every((id) => id.startsWith("b"))).toBe(true);
    expect(counted.at(-1)).toBe(305);
  });

  test("keeps the selected index when the new hits reach it", async () => {
    const s = staleSearch();
    const opened: Asset[] = [];
    const g = createGrid({ open: (a) => opened.push(a), tiles: { width: 100, height: 120, gap: 10 }, overscan: 1, ahead: 2 });
    g.show(s.first, s.next);
    g.select(85);
    await g.update(view(21 * 130));
    expect(g.selected).toBe(85);
    g.key("Enter");
    expect(opened.map((a) => a.id)).toEqual(["b85"]);
  });

  test("another error is no restart: the update fails with it", async () => {
    const g = createGrid({ open: () => {}, tiles: { width: 100, height: 120, gap: 10 }, overscan: 1, ahead: 2 });
    const asked: string[] = [];
    g.show({ total: 300, counts: {}, hits: hits(0, 100, "a"), next: "c1" }, (after) => {
      asked.push(after);
      return Promise.reject(new Error("the index is gone"));
    });
    let thrown: unknown = null;
    try {
      await g.update(view(21 * 130));
    } catch (e) {
      thrown = e;
    }
    expect(thrown instanceof Error && thrown.message === "the index is gone").toBe(true);
    expect(asked).toEqual(["c1"]);
    expect(ids(g)[0]).toBe("a80");
  });
});
