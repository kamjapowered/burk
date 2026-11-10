// main.ts: boots the app and routes it: / is the search (the bar over the
// grid, the search in the url), /a/<id> an asset (detail.ts), /p/<key> a
// pack (pack.ts), its grid the search of the pack alone, /export the export
// tray (tray.ts). x adds the selected tile, or the asset shown, to the
// tray; the header's count links to it. back from an
// asset, the grid is the one left, scrolled where it was. everything lives inside
// boot: bun bundles top-level names as globals, where one such as status
// would be window.status.
import { asset, games, packInfo, packs, search, type Asset, type Pack, type SearchQuery } from "./api";
import { countText, queryOfURL, renderChips, renderPackFilter, renderTagChip, searchable, urlOfQuery } from "./bar";
import { renderAssetPage } from "./detail";
import { h } from "./dom";
import { createGrid, PAGE, type Viewport } from "./grid";
import { keyOfPackPath, renderPackPage } from "./pack";
import { addToSelection, renderTrayPage, selectedIDs, selectionText, type TrayItem } from "./tray";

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
  const tagChip = h("div", {});
  const packFilter = h("div", {});
  const message = h("p", { class: "message" });
  const screen = h("main", {});
  const selection = h("a", {
    class: "selection-count",
    href: "/export",
    onclick: (e: Event) => {
      e.preventDefault();
      follow("/export");
    },
  });
  let listed: Pack[] = [];
  const listing = packs();
  // shown counts the screens shown: an answer for an older one is dropped.
  let shown = 0;
  // gridPage is the page (pathname and search) the grid holds the hits of,
  // "" when it holds none; gridScroll is where it was scrolled when an
  // asset was opened from it.
  let gridPage = "";
  let gridScroll = 0;

  // go shows the search q and puts it in the url, a new history entry.
  function go(q: SearchQuery): void {
    follow(urlOfQuery(q));
  }

  // follow shows the app's page at path, a new history entry.
  function follow(path: string): void {
    history.pushState(null, "", path);
    route(true);
  }

  function here(): string {
    return location.pathname + location.search;
  }

  function openAsset(a: Asset): void {
    gridScroll = grid.element.scrollTop;
    history.pushState({ path: a.path }, "", `/a/${encodeURIComponent(a.id)}`);
    route(false);
  }

  function countSelection(ids: string[]): void {
    selection.replaceChildren(ids.length === 0 ? "" : selectionText(ids.length));
  }

  // select adds id to the export's selection and counts it in the header.
  function select(id: string): void {
    countSelection(addToSelection(sessionStorage, id));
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
    tagChip.replaceChildren(renderTagChip(q.tag, () => go({ ...q, tag: undefined })));
    packFilter.replaceChildren(renderPackFilter(listed, q.pack, (pack) => go({ ...q, pack })));
  }

  // fillGrid shows the first page of q in the grid, for the screen mine;
  // the grid asks for the pages after it as it scrolls.
  async function fillGrid(q: SearchQuery, mine: number): Promise<void> {
    if (!searchable(q)) {
      grid.show({ total: 0, counts: {}, hits: [] }, () => Promise.reject(new Error("no search")));
      gridPage = "";
      count.replaceChildren();
      return;
    }
    const first = await search({ ...q, limit: PAGE });
    if (mine !== shown) return;
    grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
    gridPage = here();
    grid.element.scrollTop = 0;
    count.replaceChildren(countText(first.total));
    await grid.update(viewOf());
  }

  // keptGrid says whether the grid holds this page's hits and may be shown
  // as it was left: fresh is false (back from an asset).
  function keptGrid(fresh: boolean): boolean {
    if (fresh || gridPage === "" || gridPage !== here()) return false;
    grid.element.scrollTop = gridScroll;
    redraw();
    return true;
  }

  // showSearch shows the search in the url: the grid as it was left when
  // it holds that search and fresh is false, else the search run again.
  function showSearch(fresh: boolean): void {
    const mine = ++shown;
    message.replaceChildren();
    const q = queryOfURL(location.search);
    words.value = q.q;
    renderBar(q);
    screen.replaceChildren(message, grid.element);
    if (keptGrid(fresh)) return;
    fillGrid(q, mine).catch((e: unknown) => {
      if (mine === shown) say(e);
    });
  }

  // showPack shows the pack with key: its facts, licence, tags and nested
  // packs, and its assets in the grid, kept as it was left as showSearch
  // keeps it.
  async function showPack(key: string, fresh: boolean): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    words.value = "";
    renderBar({ q: "" });
    screen.replaceChildren(message);
    try {
      const [info, all] = await Promise.all([packInfo(key), listing]);
      if (mine !== shown) return;
      screen.replaceChildren(message, renderPackPage(info, all, { grid: grid.element, follow }));
      if (keptGrid(fresh)) return;
      await fillGrid({ q: "", pack: key }, mine);
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  async function showAsset(id: string): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    screen.replaceChildren(message);
    try {
      const a = await asset(id);
      if (mine !== shown) return;
      screen.replaceChildren(renderAssetPage(a, { addToExport: select }));
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  // showTray shows the export tray: each selected asset, as the index
  // holds it, and the games folder's games.
  async function showTray(): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    words.value = "";
    renderBar({ q: "" });
    count.replaceChildren();
    screen.replaceChildren(message);
    const ids = selectedIDs(sessionStorage);
    const items = Promise.all(
      ids.map((id): Promise<TrayItem> => asset(id).then((a) => ({ id, asset: a }), () => ({ id, asset: null }))),
    );
    const list = games().catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
    const [held, picked] = await Promise.all([items, list]);
    if (mine !== shown) return;
    screen.replaceChildren(renderTrayPage(held, picked, { store: sessionStorage, changed: countSelection, follow }));
  }

  // route shows the screen of the url; fresh runs its search again even
  // when the grid holds it.
  function route(fresh: boolean): void {
    const asset = location.pathname.match(/^\/a\/([^/]+)$/);
    const pack = keyOfPackPath(location.pathname);
    if (asset !== null) void showAsset(decodeURIComponent(asset[1]));
    else if (pack !== null) void showPack(pack, fresh);
    else if (location.pathname === "/export") void showTray();
    else showSearch(fresh);
  }

  // back leaves an asset: to the search or pack it was opened from, or else
  // to /.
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
    const onAsset = location.pathname.match(/^\/a\/([^/]+)$/);
    if (onAsset !== null) {
      if (e.key === "Escape") {
        e.preventDefault();
        back();
      } else if (e.key === "x" && document.querySelector("section.asset") !== null) {
        e.preventDefault();
        select(decodeURIComponent(onAsset[1]));
      }
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      words.focus();
      return;
    }
    if (location.pathname === "/export") return;
    if (e.key === "x") {
      const a = grid.selectedAsset;
      if (a !== null) select(a.id);
      e.preventDefault();
      return;
    }
    if (grid.key(e.key)) e.preventDefault();
  });
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));

  document.body.replaceChildren(h("header", {}, words, chips, tagChip, packFilter, count, selection), screen);
  countSelection(selectedIDs(sessionStorage));
  route(true);
  if (location.pathname === "/") words.focus();
  listing
    .then((p) => {
      listed = p;
      if (location.pathname === "/") renderBar(queryOfURL(location.search));
      else if (keyOfPackPath(location.pathname) !== null) renderBar({ q: "" });
    })
    .catch(say);
}

boot();
