// the grid catching up with a far jump, against the fake document: larger
// pages up to a cap, a loading line while it fetches, and another search
// stopping it. tiles are 100 wide, 120 tall, 10 apart; a view 450 wide holds
// 4 columns, 260 tall 2 rows; pages hold 100, a fetch at most 1,000.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset, SearchResult } from "./api";
import { createGrid, loadingText, pageSize, type Grid, type Tiles } from "./grid";
import { classes, elements, fake, fakeDocument, type FakeElement } from "../testdata/fake_document";

const tiles: Tiles = { width: 100, height: 120, gap: 10 };
const view = (scrollTop: number) => ({ scrollTop, width: 450, height: 260 });
const TOTAL = 10_000;

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function hits(from: number, to: number, s = "a"): Asset[] {
  return Array.from({ length: to - from }, (_, k) => ({
    id: `${s}${from + k}`, kind: "image", pack: "assets/tiles.zip", path: `Cells/cell_${from + k}.png`, size: 1,
  }));
}

function newGrid(): Grid {
  return createGrid({ open: () => {}, tiles, overscan: 1, ahead: 2, page: 100, maxPage: 1000 });
}

function byClass(g: Grid, c: string): FakeElement[] {
  return elements(fake(g.element)).filter((e) => classes(e).includes(c));
}

// Asked is one fetch: its cursor and how many hits it asked for.
interface Asked {
  after: string;
  limit: number;
}

// cells answers next(after, limit) with the limit hits after the cursor
// "c<n>" (n hits loaded), of TOTAL, recording each ask; held, an answer
// waits until release is called.
function cells(s = "a", held = false) {
  const asked: Asked[] = [];
  const waiting: (() => void)[] = [];
  const next = (after: string, limit: number): Promise<SearchResult> => {
    asked.push({ after, limit });
    const from = Number(after.slice(1));
    const to = Math.min(TOTAL, from + limit);
    const page: SearchResult = { total: TOTAL, counts: {}, hits: hits(from, to, s), next: to < TOTAL ? `c${to}` : undefined };
    if (!held) return Promise.resolve(page);
    return new Promise((ok) => waiting.push(() => ok(page)));
  };
  const release = () => waiting.splice(0).forEach((ok) => ok());
  return { asked, next, release };
}

const first = (s = "a"): SearchResult => ({ total: TOTAL, counts: {}, hits: hits(0, 100, s), next: "c100" });

// tick lets the promises queued so far run.
const tick = () => new Promise((ok) => setTimeout(ok, 0));

describe("pageSize", () => {
  test("near the loaded end it is one page", () => {
    expect(pageSize({ first: 20, end: 26 }, 4, 100, 2, 100, 1000)).toBe(100);
  });
  test("far past it, whole pages enough to reach the view, at most the cap", () => {
    expect(pageSize({ first: 60, end: 70 }, 4, 100, 2, 100, 1000)).toBe(200);
    expect(pageSize({ first: 2000, end: 2004 }, 4, 100, 2, 100, 1000)).toBe(1000);
  });
});

describe("a far jump", () => {
  test("asks for larger pages, up to the cap, and reaches the view in few fetches", async () => {
    const g = newGrid();
    const c = cells();
    g.show(first(), c.next);
    await g.update(view(2000 * 130)); // row 2000: hit 8,000
    expect(c.asked[0]).toEqual({ after: "c100", limit: 1000 });
    expect(c.asked.every((a) => a.limit <= 1000)).toBe(true);
    expect(c.asked.length <= 9).toBe(true);
    const drawn = byClass(g, "tile").map((e) => Number(e.getAttribute("data-index")));
    expect(drawn.includes(8000)).toBe(true);
  });

  test("says how far it loaded while it fetches, then clears it", async () => {
    const g = newGrid();
    const c = cells("a", true);
    g.show(first(), c.next);
    const done = g.update(view(2000 * 130));
    await tick();
    const shown = byClass(g, "grid-loading");
    expect(shown).toHaveLength(1);
    expect(shown[0].textContent).toBe(loadingText(100, TOTAL));
    expect(shown[0].textContent).toBe("loading 100 of 10,000");
    let finished = false;
    void done.then(() => (finished = true));
    while (!finished) {
      c.release();
      await tick();
    }
    expect(byClass(g, "tile").some((e) => Number(e.getAttribute("data-index")) === 8000)).toBe(true);
    expect(byClass(g, "grid-loading")).toEqual([]);
  });

  test("another search shown stops it: the old pages are dropped, nothing more is asked", async () => {
    const g = newGrid();
    const a = cells("a", true);
    g.show(first("a"), a.next);
    const done = g.update(view(2000 * 130));
    await tick();
    expect(a.asked).toHaveLength(1);
    const b = cells("b");
    g.show({ total: 3, counts: {}, hits: hits(0, 3, "b") }, b.next);
    expect(byClass(g, "grid-loading")).toEqual([]);
    a.release();
    await done;
    await tick();
    expect(a.asked).toHaveLength(1);
    expect(b.asked).toEqual([]);
    await g.update(view(0));
    expect(byClass(g, "tile").map((e) => e.getAttribute("data-id"))).toEqual(["b0", "b1", "b2"]);
    expect(byClass(g, "grid-loading")).toEqual([]);
  });

  test("a jump back among the loaded hits stops it", async () => {
    const g = newGrid();
    const c = cells("a", true);
    g.show(first(), c.next);
    const done = g.update(view(2000 * 130));
    await tick();
    void g.update(view(0));
    c.release();
    await done;
    await tick();
    expect(c.asked).toHaveLength(1);
    expect(byClass(g, "grid-loading")).toEqual([]);
  });
});
