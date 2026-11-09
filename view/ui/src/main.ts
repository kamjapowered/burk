// main.ts: boots the app and routes it: / is the search (the bar over the
// grid, the search in the url), /a/<id> an asset (detail.ts). back from an
// asset, the grid is the one left, scrolled where it was. everything lives inside
// boot: bun bundles top-level names as globals, where one such as status
// would be window.status.
import { asset, packs, search, type Asset, type Pack, type SearchQuery } from "./api";
import { countText, queryOfURL, renderChips, renderPackFilter, urlOfQuery } from "./bar";
import { renderAssetPage } from "./detail";
import { h } from "./dom";
import { createGrid, PAGE, type Viewport } from "./grid";
import { addToSelection, selectedIDs, selectionText } from "./tray";

function boot(): void {
  const count = h("p", { class: "count" });
  const grid = createGrid({ open: openAsset, counted: (total) => count.replaceChildren(countText(total)) });
  const words = h("input", {
    type: "search",
    placeholder: "search: door*, footstep wav",
    "aria-label": "search",
    onkeydown: (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === "Enter") go({ ...queryOfURL(location.search), q: words.value });
    },
  });
  const chips = h("div", {});
  const packFilter = h("div", {});
  const message = h("p", { class: "message" });
  const screen = h("main", {});
  const selection = h("p", { class: "selection-count" });
  let listed: Pack[] = [];
  // shown counts the screens shown: an answer for an older one is dropped.
  let shown = 0;
  // gridSearch is the location.search the grid holds the hits of, "" when
  // it holds none; gridScroll is where it was scrolled when an asset was
  // opened from it.
  let gridSearch = "";
  let gridScroll = 0;

  // go shows the search q and puts it in the url, a new history entry.
  function go(q: SearchQuery): void {
    history.pushState(null, "", urlOfQuery(q));
    route(true);
  }

  function openAsset(a: Asset): void {
    gridScroll = grid.element.scrollTop;
    history.pushState({ path: a.path }, "", `/a/${encodeURIComponent(a.id)}`);
    route(false);
  }

  function countSelection(ids: string[]): void {
    selection.replaceChildren(ids.length === 0 ? "" : selectionText(ids.length));
  }

  function viewOf(): Viewport {
    const rows = grid.element.firstElementChild;
    return {
      scrollTop: grid.element.scrollTop,
      width: rows instanceof HTMLElement ? rows.clientWidth : grid.element.clientWidth,
      height: grid.element.clientHeight,
    };
  }

  function say(e: unknown): void {
    message.replaceChildren(e instanceof Error ? e.message : String(e));
  }

  function redraw(): void {
    grid.update(viewOf()).catch(say);
  }

  function renderBar(q: SearchQuery): void {
    chips.replaceChildren(renderChips(q.kind, (kind) => go({ ...q, kind })));
    packFilter.replaceChildren(renderPackFilter(listed, q.pack, (pack) => go({ ...q, pack })));
  }

  // runSearch shows the first page of q in the grid; the grid asks for the
  // pages after it as it scrolls.
  async function runSearch(q: SearchQuery): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    if (q.q.trim() === "") {
      grid.show({ total: 0, hits: [] }, () => Promise.reject(new Error("no search")));
      gridSearch = "";
      count.replaceChildren();
      return;
    }
    try {
      const first = await search({ ...q, limit: PAGE });
      if (mine !== shown) return;
      grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
      gridSearch = location.search;
      grid.element.scrollTop = 0;
      count.replaceChildren(countText(first.total));
      await grid.update(viewOf());
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  // showSearch shows the search in the url: the grid as it was left when
  // it holds that search and fresh is false (back from an asset), else the
  // search run again.
  function showSearch(fresh: boolean): void {
    const q = queryOfURL(location.search);
    words.value = q.q;
    renderBar(q);
    screen.replaceChildren(message, grid.element);
    if (!fresh && gridSearch !== "" && gridSearch === location.search) {
      shown++;
      message.replaceChildren();
      grid.element.scrollTop = gridScroll;
      redraw();
      return;
    }
    void runSearch(q);
  }

  async function showAsset(id: string): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    screen.replaceChildren(message);
    try {
      const a = await asset(id);
      if (mine !== shown) return;
      screen.replaceChildren(renderAssetPage(a, { addToExport: (id) => countSelection(addToSelection(sessionStorage, id)) }));
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  // route shows the screen of the url; fresh runs its search again even
  // when the grid holds it.
  function route(fresh: boolean): void {
    const asset = location.pathname.match(/^\/a\/([^/]+)$/);
    if (asset !== null) void showAsset(decodeURIComponent(asset[1]));
    else showSearch(fresh);
  }

  // back leaves an asset: to the search it was opened from, or else to /.
  function back(): void {
    if (history.state !== null) history.back();
    else go({ q: "" });
  }

  // typing says whether the key goes to a field rather than to the page.
  function typing(target: EventTarget | null): boolean {
    return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
  }

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const onAsset = location.pathname.startsWith("/a/");
    if (onAsset) {
      if (e.key === "Escape") {
        e.preventDefault();
        back();
      }
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      words.focus();
      return;
    }
    if (grid.key(e.key)) e.preventDefault();
  });
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));

  document.body.replaceChildren(h("header", {}, words, chips, packFilter, count, selection), screen);
  countSelection(selectedIDs(sessionStorage));
  route(true);
  if (location.pathname === "/") words.focus();
  packs()
    .then((p) => {
      listed = p;
      if (!location.pathname.startsWith("/a/")) renderBar(queryOfURL(location.search));
    })
    .catch(say);
}

boot();
