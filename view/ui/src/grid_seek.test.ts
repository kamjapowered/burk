// the grid seeking an asset past its loaded pages, against the fake
// document: pages of the largest size up to it, none past it, -1 when the
// search ends without it or another search is shown meanwhile.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset, SearchResult } from "./api";
import { createGrid, type Grid } from "./grid";
import { fakeDocument } from "../testdata/fake_document";

const TOTAL = 5_000;

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function hits(from: number, to: number): Asset[] {
  return Array.from({ length: to - from }, (_, k) => ({
    id: `a${from + k}`, kind: "image", pack: "assets/tiles.zip", path: `Cells/cell_${from + k}.png`, size: 1,
  }));
}

function newGrid(): Grid {
  return createGrid({ open: () => {}, page: 100, maxPage: 1_000 });
}

const first: SearchResult = { total: TOTAL, counts: {}, hits: hits(0, 100), next: "c100" };

function cells(asked: number[]) {
  return (after: string, limit: number): Promise<SearchResult> => {
    asked.push(limit);
    const from = Number(after.slice(1));
    const to = Math.min(TOTAL, from + limit);
    return Promise.resolve({ total: TOTAL, counts: {}, hits: hits(from, to), next: to < TOTAL ? `c${to}` : undefined });
  };
}

test("seek: a loaded hit asks for nothing", async () => {
  const asked: number[] = [];
  const g = newGrid();
  g.show(first, cells(asked));
  expect(await g.seek("a42")).toBe(42);
  expect(asked).toEqual([]);
});

test("seek: a hit past the loaded pages fetches the largest pages up to it, none past it", async () => {
  const asked: number[] = [];
  const g = newGrid();
  g.show(first, cells(asked));
  expect(await g.seek("a2500")).toBe(2_500);
  expect(asked).toEqual([1_000, 1_000, 1_000]);
});

test("seek: an id no hit holds is -1, once the search ends", async () => {
  const asked: number[] = [];
  const g = newGrid();
  g.show(first, cells(asked));
  expect(await g.seek("b1")).toBe(-1);
  expect(asked.length).toBe(5);
});

test("seek: another search shown meanwhile is -1", async () => {
  const asked: number[] = [];
  const g = newGrid();
  g.show(first, cells(asked));
  const sought = g.seek("a4000");
  g.show(first, cells(asked));
  expect(await sought).toBe(-1);
});
