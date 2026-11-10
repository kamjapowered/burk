// grid_layout.ts: the grid's arithmetic. slots all have one size, so where
// each sits, which rows the view holds, when to fetch the next page and
// where an arrow moves the selection are pure functions of numbers.

// Tiles is one tile's size and the space between tiles, in css pixels.
export interface Tiles {
  width: number;
  height: number; // the image's square and the name under it
  gap: number;
}

// TILES is the grid's slot: a 128 px face and its 24 px name, 16 apart
// (decisions/0013).
export const TILES: Tiles = { width: 128, height: 152, gap: 16 };

// OVERSCAN is how many rows above and below the view are drawn too, so a
// scroll does not show them blank.
export const OVERSCAN = 2;

// AHEAD is how many rows past the view a page is fetched before it is needed.
export const AHEAD = 6;

// PAGE is how many hits a page holds; MAX_PAGE how many one fetch may ask
// for when the view is far past the loaded hits, so a jump to the end of
// 30,000 takes 15 fetches, not 150.
export const PAGE = 200;
export const MAX_PAGE = 2000;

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

// pageSize is how many hits the next fetch asks for: page, or, when the rows
// wanted plus ahead reach further past the loaded hits, enough whole pages
// to reach them, at most max.
export function pageSize(rows: RowRange, columns: number, loaded: number, ahead: number, page: number, max: number): number {
  const need = (rows.end + ahead) * columns - loaded;
  return Math.min(max, Math.max(page, Math.ceil(need / page) * page));
}

// loadingText is what the grid says while it fetches its way to the rows in
// view: "loading 4,200 of 30,000".
export function loadingText(loaded: number, total: number): string {
  return `loading ${loaded.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;
}

// ARROWS are the keys that move the selection.
export const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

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
