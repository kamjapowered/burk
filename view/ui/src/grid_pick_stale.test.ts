// a range picked when the grid starts over on a stale cursor: it collapses
// to the selected index, its new asset called out (decisions/0025). tiles
// are 100 wide, 120 tall, 10 apart; a view 450 wide holds 4 columns.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { StaleCursor, type Asset, type SearchResult } from "./api";
import { createGrid } from "./grid";
import { fakeDocument } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function hits(from: number, to: number, s: string): Asset[] {
  return Array.from({ length: to - from }, (_, k) => ({ id: `${s}${from + k}`, kind: "image", pack: "assets/tiles.zip", path: `c_${from + k}.png`, size: 1 }));
}

test("a stale cursor while a range is picked collapses it to the selected index", async () => {
  const heard: string[][] = [];
  const g = createGrid({ open: () => {}, picked: (as) => heard.push(as.map((a) => a.id)), tiles: { width: 100, height: 120, gap: 10 }, overscan: 1, ahead: 2 });
  const next = (after: string): Promise<SearchResult> =>
    after === "c1" ? Promise.reject(new StaleCursor("stale")) : Promise.resolve({ total: 300, counts: {}, hits: hits(0, 100, "b"), next: "d1" });
  g.show({ total: 300, counts: {}, hits: hits(0, 100, "a"), next: "c1" }, next);
  await g.update({ scrollTop: 0, width: 450, height: 260 });
  g.select(2);
  g.extend(6);
  await g.update({ scrollTop: 24 * 130, width: 450, height: 260 });
  expect(g.picked.map((a) => a.id)).toEqual(["b6"]);
  expect(heard.at(-1)).toEqual(["b6"]);
});
