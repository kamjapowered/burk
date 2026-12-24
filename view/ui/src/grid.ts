// grid.ts: the virtualized grid. tiles all have one size, so where each sits,
// which rows the view holds and when to fetch the next page is arithmetic,
// grid_layout.ts's pure functions; only the visible rows, and a few around
// them, exist in the dom. a tile itself is tile.ts's.
import { StaleCursor, type Asset, type SearchResult } from "./api";
import { h } from "./dom";
import {
  AHEAD, ARROWS, columnsFor, loadingText, MAX_PAGE, moveSelection, needsPage, OVERSCAN, PAGE, pageSize, rowCount, scrollToShow, tileAt, TILES, totalHeight, visibleRows,
  type RowRange, type Tiles, type Viewport,
} from "./grid_layout";
import { listenTile } from "./grid_mouse";
import { createPicking } from "./grid_pick";
import { hitAtIn, seekIn, type Reach, type Reaching } from "./grid_reach";
import type { ThumbQueue } from "./thumb_queue";
import { markTile, renderTile } from "./tile";

export { durationText, renderTile } from "./tile";
export {
  AHEAD, columnsFor, loadingText, MAX_PAGE, moveSelection, needsPage, OVERSCAN, PAGE, pageSize, rowCount, scrollToShow, tileAt, TILES, totalHeight, visibleRows,
  type Point, type RowRange, type Tiles, type Viewport,
} from "./grid_layout";

// GridOptions are what a grid calls out to.
export interface GridOptions {
  open: (a: Asset) => void; // enter on the selected tile, or a double click on one
  counted?: (total: number) => void; // a fetched page's total, which a restart may change
  chosen?: (a: Asset | null) => void; // the selected tile's asset, each time the selection changes
  picked?: (assets: Asset[]) => void; // the picked tiles' assets, in the grid's order, each time they change
  inBag?: (id: string) => boolean; // whether a tile carries the bag's mark; none when left out
  thumbs?: ThumbQueue; // draws the models' missing thumbnails; none are when left out
  tiles?: Tiles; // TILES when left out
  overscan?: number; // OVERSCAN when left out
  ahead?: number; // AHEAD when left out
  page?: number; // PAGE when left out
  maxPage?: number; // MAX_PAGE when left out
}

// Grid is the grid of one search's results at a time; Reaching its walks
// past the loaded pages.
export interface Grid extends Reaching {
  // element is the scroller, class "grid": a child as tall as every row of the search, holding
  // the drawn rows' tiles and nothing else. a scroll past the loaded rows fetches the pages up to it.
  readonly element: HTMLElement;
  // selected is the selected tile's index, selectedAsset its asset; -1 and null for none.
  readonly selected: number;
  readonly selectedAsset: Asset | null;
  // show starts over with a search's first page: the old tiles, selection
  // and any page still being fetched for them are dropped. next fetches the
  // page after a cursor, or the first page for "": on StaleCursor, the
  // grid starts over from the first page, keeping the selected index when
  // the new hits reach it. next is asked for pageSize's limit: a view far past the loaded hits
  // asks larger pages until reached, saying loadingText in a .grid-loading over the view;
  // another search shown, or a view moved back among the loaded hits, stops it.
  show(first: SearchResult, next: (after: string, limit: number) => Promise<SearchResult>): void;
  // update draws the rows view shows at once, then fetches the next page
  // when they near the loaded end, one fetch at a time, and draws again once
  // it is in; it resolves then. the latest view is kept for the keys.
  update(view: Viewport): Promise<void>;
  // select selects the tile at index (class "selected", aria-selected).
  select(index: number): void;
  // selectID selects the loaded tile holding id, scrolled into view, and
  // says whether one does; when none does, the selection is dropped.
  selectID(id: string): boolean;
  // picked are the picked tiles' assets in the grid's order: the range
  // from the anchor (the last plain selection) to the selected tile, one
  // with no range, none with nothing selected.
  readonly picked: Asset[];
  // extend picks the tiles from the anchor to index, index selected; with
  // no anchor it selects index alone.
  extend(index: number): void;
  // collapse makes a range picked its selected tile alone, and says
  // whether there was one (grid_pick.ts).
  collapse(): boolean;
  // picks counts the selections made: select, selectID, a click, a key.
  readonly picks: number;
  // markBag draws the bag's mark again on the drawn tiles, as inBag says.
  markBag(): void;
  // key handles an arrow (moveSelection, then scrollToShow the selected
  // tile; extend, with shift, picks from the anchor to it), Enter (opens
  // the selected tile) or Escape (a range picked collapses to its selected
  // tile), and says whether it did.
  key(key: string, extend?: boolean): boolean;
}

// viewOfGrid is what the grid's scroller el shows now: its scroll, its
// rows' width (the scrollbar left out) and its height.
export function viewOfGrid(el: HTMLElement): Viewport {
  const rows = el.firstElementChild;
  return { scrollTop: el.scrollTop, width: rows instanceof HTMLElement ? rows.clientWidth : el.clientWidth, height: el.clientHeight };
}

// createGrid returns an empty grid; a slot's mouse is grid_mouse.ts's.
export function createGrid(opts: GridOptions): Grid {
  const tiles = opts.tiles ?? TILES;
  const overscan = opts.overscan ?? OVERSCAN;
  const ahead = opts.ahead ?? AHEAD;
  const rows = h("div", { class: "grid-rows" });
  const element = h("div", { class: "grid" }, rows);

  let hits: Asset[] = [];
  let total = 0;
  let cursor: string | undefined;
  const page = opts.page ?? PAGE;
  const maxPage = opts.maxPage ?? MAX_PAGE;
  const loading = h("div", { class: "grid-loading" });
  let fetchPage: (after: string, limit: number) => Promise<SearchResult> = () => Promise.reject(new Error("no search shown"));
  // search counts the searches shown: a page that lands for an older one is
  // dropped.
  let search = 0;
  let fetching: Promise<void> | null = null;
  let view: Viewport = { scrollTop: 0, width: 0, height: 0 };
  let seeking = false; // while seek fetches
  let drawnColumns = 0;
  const drawn = new Map<number, HTMLElement>();

  function columns(): number {
    return columnsFor(view.width, tiles);
  }

  const inBag = opts.inBag ?? (() => false);

  // the selection and the range picked; every picked tile is drawn selected.
  const picking = createPicking({ hits: () => hits, marked: markAll, chosen: opts.chosen, picked: opts.picked });

  function markAll(): void {
    for (const [i, el] of drawn) markTile(el, picking.isPicked(i), inBag(hits[i].id));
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
    rows.style.height = `${totalHeight(Math.max(total, hits.length), cols, tiles)}px`;
    // the rows in view, loaded or not; only the loaded ones have tiles.
    const range = visibleRows(view.scrollTop, view.height, rowCount(Math.max(total, hits.length), cols), tiles, overscan);
    const first = Math.min(range.first * cols, hits.length);
    const end = Math.min(range.end * cols, hits.length);
    showLoading(seeking || (cursor !== undefined && range.end * cols > hits.length && hits.length < total));
    for (const [i, el] of drawn) {
      if (i < first || i >= end) {
        el.remove();
        drawn.delete(i);
      }
    }
    for (let i = first; i < end; i++) {
      if (drawn.has(i)) continue;
      const el = renderTile(hits[i], i, inBag(hits[i].id), opts.thumbs);
      const at = tileAt(i, cols, tiles);
      el.style.left = `${at.x}px`;
      el.style.top = `${at.y}px`;
      listenTile(el, i, { select: picking.select, extend: picking.extend, open: (index) => opts.open(hits[index]) });
      markTile(el, picking.isPicked(i), inBag(hits[i].id));
      rows.appendChild(el);
      drawn.set(i, el);
    }
    return range;
  }

  // showLoading puts loadingText over the view while on, and takes it away.
  function showLoading(on: boolean): void {
    if (!on) {
      loading.remove();
      return;
    }
    loading.textContent = loadingText(hits.length, total);
    loading.style.top = `${view.scrollTop}px`;
    if (loading.parentNode === null) rows.appendChild(loading);
  }

  // reveal scrolls the element to show the selected tile whole
  // (scrollToShow), drawing the rows it then shows.
  function reveal(): void {
    const top = scrollToShow(picking.selected, columns(), view.scrollTop, view.height, tiles);
    if (top === view.scrollTop) return;
    // the scroll event this fires brings the update that fetches.
    element.scrollTop = top;
    view = { ...view, scrollTop: top };
    draw();
  }

  // fetchNext fetches the page after cursor for the search shown now and
  // appends it, or, the cursor stale, the first page again in place of every
  // hit; a page that lands after another search was shown is dropped.
  async function fetchNext(after: string, limit: number): Promise<void> {
    const mine = search;
    try {
      let restart = false;
      const got = await fetchPage(after, limit).catch((e: unknown) => {
        if (!(e instanceof StaleCursor) || mine !== search) throw e;
        restart = true;
        return fetchPage("", limit);
      });
      if (mine !== search) return;
      if (restart) clear();
      hits = restart ? got.hits.slice() : hits.concat(got.hits);
      // a restart may put another asset at the selected index.
      if (restart) picking.restarted();
      total = got.total;
      opts.counted?.(total);
      // a page with no hits ends the search, whatever it says follows.
      cursor = got.hits.length > 0 ? got.next : undefined;
    } finally {
      if (mine === search) {
        fetching = null;
        loading.remove();
      }
    }
  }

  const indexOf = (id: string) => hits.findIndex((a) => a.id === id);

  // reach is the grid as grid_reach.ts walks it past the loaded pages.
  const reach: Reach = {
    indexOf,
    loaded: (index) => (index >= 0 && index < hits.length ? hits[index] : null),
    async more(limit: number): Promise<boolean> {
      if (cursor === undefined && fetching === null) return false;
      await (fetching ?? (fetching = fetchNext(cursor ?? "", limit)));
      return true;
    },
    search: () => search,
    picks: () => picking.picks,
    seeking(on: boolean): void {
      seeking = on;
      if (on) showLoading(true);
      else draw();
    },
  };

  async function update(v: Viewport): Promise<void> {
    view = v;
    const mine = search;
    const range = draw();
    if (fetching !== null) {
      await fetching;
      return;
    }
    if (cursor === undefined || !needsPage(range, columns(), hits.length, total, ahead)) return;
    fetching = fetchNext(cursor, pageSize(range, columns(), hits.length, ahead, page, maxPage));
    await fetching;
    // drawn with the latest view, which may need the page after this one.
    if (mine === search) await update(view);
  }

  return {
    element,
    get selected() {
      return picking.selected;
    },
    get picks() {
      return picking.picks;
    },
    get picked() {
      return picking.picked;
    },
    extend: picking.extend,
    collapse: picking.collapse,
    get selectedAsset() {
      return hits[picking.selected] ?? null;
    },
    show(first: SearchResult, next: (after: string, limit: number) => Promise<SearchResult>): void {
      search++;
      fetching = null;
      clear();
      loading.remove();
      hits = first.hits.slice();
      total = first.total;
      cursor = first.next;
      seeking = false;
      fetchPage = next;
      rows.style.height = `${totalHeight(Math.max(total, hits.length), columns(), tiles)}px`;
      picking.drop();
    },
    update,
    select: picking.select,
    selectID(id: string): boolean {
      const index = indexOf(id);
      picking.select(index);
      if (index >= 0) reveal();
      return index >= 0;
    },
    seek: (id: string, going = () => true) => seekIn(reach, id, maxPage, going),
    indexOf,
    hitAt: (index: number) => hitAtIn(reach, index, page),
    markBag: markAll,
    key(key: string, extend = false): boolean {
      const selected = picking.selected;
      if (key === "Enter") {
        if (selected < 0) return false;
        opts.open(hits[selected]);
        return true;
      }
      if (key === "Escape") return picking.collapse();
      if (!ARROWS.has(key) || hits.length === 0) return false;
      (extend ? picking.extend : picking.select)(moveSelection(selected, key, columns(), hits.length));
      reveal();
      return true;
    },
  };
}
