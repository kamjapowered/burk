// grid.ts: the virtualized grid. tiles all have one size, so where each sits,
// which rows the view holds and when to fetch the next page is arithmetic,
// in the pure functions below; only the visible rows, and a few around
// them, exist in the dom. a tile itself is tile.ts's.
import { StaleCursor, type Asset, type SearchResult } from "./api";
import { h } from "./dom";
import { renderTile } from "./tile";

export { durationText, renderTile } from "./tile";

// Tiles is one tile's size and the space between tiles, in css pixels.
export interface Tiles {
  width: number;
  height: number; // the image's square and the name under it
  gap: number;
}

// TILES is the grid's tile: 128 px wide, 160 tall with the name (design/ui.md).
export const TILES: Tiles = { width: 128, height: 160, gap: 8 };

// OVERSCAN is how many rows above and below the view are drawn too, so a
// scroll does not show them blank.
export const OVERSCAN = 2;

// AHEAD is how many rows past the view a page is fetched before it is needed.
export const AHEAD = 6;

// RowRange is the rows from first up to, not including, end.
export interface RowRange {
  first: number;
  end: number;
}

// Point is a tile's top left corner inside the grid.
export interface Point {
  x: number;
  y: number;
}

// Viewport is what the grid's scroller shows: how far it is scrolled and
// its size.
export interface Viewport {
  scrollTop: number;
  width: number;
  height: number;
}

// columnsFor is how many tiles fit side by side in width: the tiles and the
// gaps between them, never fewer than one.
export function columnsFor(width: number, t: Tiles): number {
  return Math.max(1, Math.floor((width + t.gap) / (t.width + t.gap)));
}

// rowCount is how many rows count tiles fill, columns to a row.
export function rowCount(count: number, columns: number): number {
  return Math.ceil(count / columns);
}

// totalHeight is the height of count tiles: every row, each a tile and a gap.
export function totalHeight(count: number, columns: number, t: Tiles): number {
  return rowCount(count, columns) * (t.height + t.gap);
}

// visibleRows are the rows of rows the view from scrollTop, viewHeight tall,
// shows any part of, with overscan rows more on each side, within
// [0, rows).
export function visibleRows(scrollTop: number, viewHeight: number, rows: number, t: Tiles, overscan: number): RowRange {
  const row = t.height + t.gap;
  const end = Math.min(rows, Math.ceil((scrollTop + viewHeight) / row) + overscan);
  const first = Math.max(0, Math.floor(scrollTop / row) - overscan);
  return { first: Math.min(first, end), end };
}

// tileAt is where the tile at index sits: its column times a tile and a
// gap across, its row times a tile and a gap down.
export function tileAt(index: number, columns: number, t: Tiles): Point {
  return { x: (index % columns) * (t.width + t.gap), y: Math.floor(index / columns) * (t.height + t.gap) };
}

// needsPage says whether to fetch the next page: more matched than loaded,
// and the drawn rows plus ahead rows reach the loaded tiles' end.
export function needsPage(rows: RowRange, columns: number, loaded: number, total: number, ahead: number): boolean {
  return loaded < total && (rows.end + ahead) * columns >= loaded;
}

// ARROWS are the keys that move the selection.
const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

// moveSelection is where key moves the selection at index among count
// tiles, columns to a row: ArrowLeft and ArrowRight one tile, through row
// ends; ArrowUp and ArrowDown one row, staying put when that row has no
// tile there. with nothing selected (-1), an arrow selects the first tile.
// any other key, or no tiles, leaves index as it is.
export function moveSelection(index: number, key: string, columns: number, count: number): number {
  if (count === 0 || !ARROWS.has(key)) return index;
  if (index < 0) return 0;
  const step = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : key === "ArrowUp" ? -columns : columns;
  const to = index + step;
  return to >= 0 && to < count ? to : index;
}

// scrollToShow is the scrollTop that shows the tile at index whole, moving
// the view as little as it can: unchanged when it is already shown.
export function scrollToShow(index: number, columns: number, scrollTop: number, viewHeight: number, t: Tiles): number {
  const top = tileAt(index, columns, t).y;
  const bottom = top + t.height;
  if (top < scrollTop) return top;
  if (bottom > scrollTop + viewHeight) return bottom - viewHeight;
  return scrollTop;
}

// GridOptions are what a grid calls out to.
export interface GridOptions {
  open: (a: Asset) => void; // enter on the selected tile
  counted?: (total: number) => void; // a fetched page's total, which a restart may change
  tiles?: Tiles; // TILES when left out
  overscan?: number; // OVERSCAN when left out
  ahead?: number; // AHEAD when left out
}

// Grid is the grid of one search's results at a time.
export interface Grid {
  // element is the scroller, class "grid": a child as tall as every loaded
  // row, holding the tiles of the drawn rows and nothing else.
  readonly element: HTMLElement;
  // selected is the index of the selected tile; -1 when none is.
  readonly selected: number;
  // show starts over with a search's first page: the old tiles, selection
  // and any page still being fetched for them are dropped. next fetches the
  // page after a cursor, or the first page for "": when it throws
  // StaleCursor, the grid starts over from the first page, keeping the
  // selected index when the new hits reach it.
  show(first: SearchResult, next: (after: string) => Promise<SearchResult>): void;
  // update draws the rows view shows at once, before it returns, then
  // fetches the next page when they near the loaded end, one fetch at a
  // time, and draws again once it is in; it resolves then. the latest view
  // is kept for the keys.
  update(view: Viewport): Promise<void>;
  // select selects the tile at index (class "selected", aria-selected).
  select(index: number): void;
  // key handles an arrow (moveSelection, then scrolls the element to show
  // the selected tile, scrollToShow) or Enter (opens the selected tile),
  // and says whether it did.
  key(key: string): boolean;
}

// createGrid returns an empty grid. a click on a tile selects it.
export function createGrid(opts: GridOptions): Grid {
  const tiles = opts.tiles ?? TILES;
  const overscan = opts.overscan ?? OVERSCAN;
  const ahead = opts.ahead ?? AHEAD;
  const rows = h("div", { class: "grid-rows" });
  const element = h("div", { class: "grid" }, rows);

  let hits: Asset[] = [];
  let total = 0;
  let cursor: string | undefined;
  let fetchPage: (after: string) => Promise<SearchResult> = () => Promise.reject(new Error("no search shown"));
  // search counts the searches shown: a page that lands for an older one is
  // dropped.
  let search = 0;
  let fetching: Promise<void> | null = null;
  let view: Viewport = { scrollTop: 0, width: 0, height: 0 };
  let selected = -1;
  let drawnColumns = 0;
  const drawn = new Map<number, HTMLElement>();

  function columns(): number {
    return columnsFor(view.width, tiles);
  }

  function mark(el: HTMLElement, on: boolean): void {
    el.setAttribute("class", on ? "tile selected" : "tile");
    el.setAttribute("aria-selected", on ? "true" : "false");
  }

  function clear(): void {
    for (const el of drawn.values()) el.remove();
    drawn.clear();
  }

  // draw puts the tiles of the rows view shows in the dom, and only them.
  function draw(): RowRange {
    const cols = columns();
    if (cols !== drawnColumns) {
      clear();
      drawnColumns = cols;
    }
    rows.style.height = `${totalHeight(hits.length, cols, tiles)}px`;
    const range = visibleRows(view.scrollTop, view.height, rowCount(hits.length, cols), tiles, overscan);
    const first = range.first * cols;
    const end = Math.min(range.end * cols, hits.length);
    for (const [i, el] of drawn) {
      if (i < first || i >= end) {
        el.remove();
        drawn.delete(i);
      }
    }
    for (let i = first; i < end; i++) {
      if (drawn.has(i)) continue;
      const el = renderTile(hits[i], i);
      const at = tileAt(i, cols, tiles);
      el.style.left = `${at.x}px`;
      el.style.top = `${at.y}px`;
      const index = i;
      el.addEventListener("click", () => select(index));
      if (i === selected) mark(el, true);
      rows.appendChild(el);
      drawn.set(i, el);
    }
    return range;
  }

  function select(index: number): void {
    const was = drawn.get(selected);
    if (was !== undefined) mark(was, false);
    selected = index >= 0 && index < hits.length ? index : -1;
    const now = drawn.get(selected);
    if (now !== undefined) mark(now, true);
  }

  // fetchNext fetches the page after cursor for the search shown now and
  // appends it, or, the cursor stale, the first page again in place of every
  // hit; a page that lands after another search was shown is dropped.
  async function fetchNext(after: string): Promise<void> {
    const mine = search;
    try {
      let restart = false;
      const page = await fetchPage(after).catch((e: unknown) => {
        if (!(e instanceof StaleCursor) || mine !== search) throw e;
        restart = true;
        return fetchPage("");
      });
      if (mine !== search) return;
      if (restart) clear();
      hits = restart ? page.hits.slice() : hits.concat(page.hits);
      if (selected >= hits.length) selected = -1;
      total = page.total;
      opts.counted?.(total);
      // a page with no hits ends the search, whatever it says follows.
      cursor = page.hits.length > 0 ? page.next : undefined;
    } finally {
      if (mine === search) fetching = null;
    }
  }

  async function update(v: Viewport): Promise<void> {
    view = v;
    const mine = search;
    const range = draw();
    if (fetching !== null) {
      await fetching;
      return;
    }
    if (cursor === undefined || !needsPage(range, columns(), hits.length, total, ahead)) return;
    fetching = fetchNext(cursor);
    await fetching;
    // drawn with the latest view, which may need the page after this one.
    if (mine === search) await update(view);
  }

  return {
    element,
    get selected() {
      return selected;
    },
    show(first: SearchResult, next: (after: string) => Promise<SearchResult>): void {
      search++;
      fetching = null;
      clear();
      hits = first.hits.slice();
      total = first.total;
      cursor = first.next;
      fetchPage = next;
      selected = -1;
    },
    update,
    select,
    key(key: string): boolean {
      if (key === "Enter") {
        if (selected < 0) return false;
        opts.open(hits[selected]);
        return true;
      }
      if (!ARROWS.has(key) || hits.length === 0) return false;
      const cols = columns();
      select(moveSelection(selected, key, cols, hits.length));
      const top = scrollToShow(selected, cols, view.scrollTop, view.height, tiles);
      if (top !== view.scrollTop) {
        // the scroll event this fires brings the update that fetches.
        element.scrollTop = top;
        view = { ...view, scrollTop: top };
        draw();
      }
      return true;
    },
  };
}
