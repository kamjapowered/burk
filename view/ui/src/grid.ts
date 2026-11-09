// grid.ts: the virtualized grid. tiles all have one size, so where each sits,
// which rows the view holds and when to fetch the next page is arithmetic
// (the pure functions, tested by grid.test.ts); only the visible rows, and
// a few around them, exist in the dom.
import type { Asset, SearchResult } from "./api";

// Tiles is one tile's size and the space between tiles, in css pixels.
export interface Tiles {
  width: number;
  height: number; // the image's square and the name under it
  gap: number;
}

// TILES is the grid's tile: 128 px wide, 160 tall with the name (design/ui.md).
export const TILES: Tiles = { width: 0, height: 0, gap: 0 };

// OVERSCAN is how many rows above and below the view are drawn too, so a
// scroll does not show them blank.
export const OVERSCAN = 0;

// AHEAD is how many rows past the view a page is fetched before it is needed.
export const AHEAD = 0;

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
  return 0;
}

// rowCount is how many rows count tiles fill, columns to a row.
export function rowCount(count: number, columns: number): number {
  return 0;
}

// totalHeight is the height of count tiles: every row, each a tile and a gap.
export function totalHeight(count: number, columns: number, t: Tiles): number {
  return 0;
}

// visibleRows are the rows of rows the view from scrollTop, viewHeight tall,
// shows any part of, with overscan rows more on each side, within
// [0, rows).
export function visibleRows(scrollTop: number, viewHeight: number, rows: number, t: Tiles, overscan: number): RowRange {
  return { first: 0, end: 0 };
}

// tileAt is where the tile at index sits: its column times a tile and a
// gap across, its row times a tile and a gap down.
export function tileAt(index: number, columns: number, t: Tiles): Point {
  return { x: 0, y: 0 };
}

// needsPage says whether to fetch the next page: more matched than loaded,
// and the drawn rows plus ahead rows reach the loaded tiles' end.
export function needsPage(rows: RowRange, columns: number, loaded: number, total: number, ahead: number): boolean {
  return false;
}

// moveSelection is where key moves the selection at index among count
// tiles, columns to a row: ArrowLeft and ArrowRight one tile, through row
// ends; ArrowUp and ArrowDown one row, staying put when that row has no
// tile there. with nothing selected (-1), an arrow selects the first tile.
// any other key, or no tiles, leaves index as it is.
export function moveSelection(index: number, key: string, columns: number, count: number): number {
  return index;
}

// scrollToShow is the scrollTop that shows the tile at index whole, moving
// the view as little as it can: unchanged when it is already shown.
export function scrollToShow(index: number, columns: number, scrollTop: number, viewHeight: number, t: Tiles): number {
  return scrollTop;
}

// durationText is an audio tile's length: seconds with one decimal under a
// minute ("0.5 s", "12.0 s"), m:ss from a minute on ("1:05").
export function durationText(ms: number): string {
  return "";
}

// renderTile is the tile of a, the index-th hit: a div.tile carrying
// data-id and data-index, its face, and a .name under it holding the file's
// name, not its folders. an image's face is an <img> of /raw/<id> (m11
// swaps in /thumb), an audio's its duration, a font's "Aa", anything
// else's its extension.
export function renderTile(a: Asset, index: number): HTMLElement {
  return document.createElement("div");
}

// GridOptions are what a grid calls out to.
export interface GridOptions {
  open: (a: Asset) => void; // enter on the selected tile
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
  // page after a cursor.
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
  const element = document.createElement("div");
  return {
    element,
    selected: -1,
    show: () => {},
    update: async () => {},
    select: () => {},
    key: () => false,
  };
}
