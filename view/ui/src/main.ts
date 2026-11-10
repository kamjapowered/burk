// main.ts: boots the app and routes it: / is the search (the kind tabs and
// the panel of slots, the side beside them, the search in the url), /a/<id>
// an asset (detail.ts), /p/<key> a pack (pack.ts), its grid the search of
// the pack alone, /export the export tray (tray.ts). the bar (header.ts) is
// on all of them. x puts the selected slot, or the asset shown, in the bag;
// space plays the selected audio. back from an asset, the grid is the one
// left, scrolled where it was. everything lives inside boot: bun bundles
// top-level names as globals, where one such as status would be
// window.status.
import { asset, games, packInfo, packs, search, type Asset, type Pack, type SearchQuery } from "./api";
import { queryOfURL, renderPackFilter, searchable, urlOfQuery } from "./bar";
import { renderAssetPage } from "./detail";
import { h } from "./dom";
import { createGrid, PAGE, type Viewport } from "./grid";
import { createBar } from "./header";
import { keyOfPackPath, renderPackPage } from "./pack";
import { createSearchPanel } from "./search";
import { createSide } from "./side";
import { addToSelection, renderTrayPage, selectedIDs, type TrayItem } from "./tray";

function boot(): void {
  const message = h("p", { class: "message" });
  const screen = h("main", {});
  const page = h("div", { class: "page" });
  // player plays the selected audio slot on space: one <audio>, kept in the
  // page so it plays on while the selection moves.
  const player = h("audio", { class: "player", preload: "none" });
  let bag = new Set<string>();
  const side = createSide({ open: openAsset, play, put: (a) => select(a.id), follow, packInfo, asset });
  const grid = createGrid({
    open: openAsset,
    counted: (total) => results.counted(total),
    chosen: (a) => side.choose(a),
    inBag: (id) => bag.has(id),
  });
  const results = createSearchPanel({ grid: grid.element, go, keys: (on) => side.showKeys(on) });
  const bar = createBar({ find: (words) => go({ ...queryOfURL(location.search), q: words }), follow });
  let listed: Pack[] = [];
  const listing = packs();
  // shown counts the screens shown: an answer for an older one is dropped.
  let shown = 0;
  // gridPage is the page (pathname and search) the grid holds the hits of,
  // "" when it holds none, gridCounts and gridTotal its counts; gridScroll
  // is where it was scrolled when an asset was opened from it.
  let gridPage = "";
  let gridCounts: Record<string, number> = {};
  let gridTotal = 0;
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

  // bagged shows the bag's ids: the bar's counter, the side's bag, the slots' marks.
  function bagged(ids: string[]): void {
    bag = new Set(ids);
    bar.countBag(ids.length);
    side.showBag(ids);
    grid.markBag();
  }

  // select puts id in the bag.
  function select(id: string): void {
    bagged(addToSelection(sessionStorage, id));
  }

  // play plays a's sound, or stops it when it is the one playing.
  function play(a: Asset): void {
    const src = `/raw/${encodeURIComponent(a.id)}`;
    if (player.getAttribute("src") === src && !player.paused) {
      player.pause();
      player.currentTime = 0;
      return;
    }
    player.setAttribute("src", src);
    player.play().catch(say);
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

  function showPackFilter(q: SearchQuery): void {
    bar.showPackFilter(renderPackFilter(listed, q.pack, (pack) => go({ ...q, pack })));
  }

  // fillGrid shows the first page of q in the grid, for the screen mine,
  // the search screen's results around it when shownResults; the grid asks for
  // the pages after it as it scrolls.
  async function fillGrid(q: SearchQuery, mine: number, shownResults: boolean): Promise<void> {
    const first = await search({ ...q, limit: PAGE });
    if (mine !== shown) return;
    grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
    gridPage = here();
    gridCounts = first.counts;
    gridTotal = first.total;
    grid.element.scrollTop = 0;
    if (shownResults) results.showResults(q, first.counts, first.total);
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
    // a pack's licence may have been confirmed since: its page is one click away.
    side.forgetPacks();
    const q = queryOfURL(location.search);
    bar.words.value = q.q;
    showPackFilter(q);
    results.showMark(q);
    page.replaceChildren(screen, side.element);
    if (!searchable(q)) {
      screen.replaceChildren(message, results.panel);
      grid.show({ total: 0, counts: {}, hits: [] }, () => Promise.reject(new Error("no search")));
      gridPage = "";
      results.showStart(listing);
      return;
    }
    screen.replaceChildren(message, results.tabs, results.panel);
    // the kept grid goes back in its panel before its scroll is set.
    if (!fresh && gridPage !== "" && gridPage === here()) results.showResults(q, gridCounts, gridTotal);
    if (keptGrid(fresh)) return;
    fillGrid(q, mine, true).catch((e: unknown) => {
      if (mine === shown) say(e);
    });
  }

  // showPack shows the pack with key: its facts, licence, tags and nested
  // packs, and its assets in the grid, kept as it was left as showSearch
  // keeps it.
  async function showPack(key: string, fresh: boolean): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    try {
      const [info, all] = await Promise.all([packInfo(key), listing]);
      if (mine !== shown) return;
      screen.replaceChildren(message, renderPackPage(info, all, { grid: grid.element, follow }));
      if (keptGrid(fresh)) return;
      await fillGrid({ q: "", pack: key }, mine, false);
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  async function showAsset(id: string): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    try {
      const a = await asset(id);
      if (mine !== shown) return;
      screen.replaceChildren(renderAssetPage(a, { addToExport: select }));
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  // showTray shows the export tray: each asset in the bag, as the index
  // holds it, and the games folder's games.
  async function showTray(): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    const ids = selectedIDs(sessionStorage);
    const items = Promise.all(
      ids.map((id): Promise<TrayItem> => asset(id).then((a) => ({ id, asset: a }), () => ({ id, asset: null }))),
    );
    const list = games().catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
    const [held, picked] = await Promise.all([items, list]);
    if (mine !== shown) return;
    screen.replaceChildren(renderTrayPage(held, picked, { store: sessionStorage, changed: bagged, follow }));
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
    // space and enter on a focused button or link are its own.
    if ((e.key === " " || e.key === "Enter") && (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) return;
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
      bar.words.focus();
      return;
    }
    if (location.pathname === "/export") return;
    const a = grid.selectedAsset;
    if (e.key === "x") {
      if (a !== null) select(a.id);
      e.preventDefault();
      return;
    }
    if (e.key === " " && a !== null && a.kind === "audio") {
      e.preventDefault();
      play(a);
      return;
    }
    if (grid.key(e.key)) e.preventDefault();
  });
  // the side's play turns to stop while the player plays.
  const playingID = () => (player.paused ? null : decodeURIComponent((player.getAttribute("src") ?? "").replace(/^\/raw\//, "")));
  for (const type of ["play", "pause", "ended"]) player.addEventListener(type, () => side.playing(playingID()));
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));

  document.body.replaceChildren(bar.element, page, player);
  bagged(selectedIDs(sessionStorage));
  route(true);
  if (location.pathname === "/") bar.words.focus();
  listing
    .then((p) => {
      listed = p;
      bar.showPacks(p);
      if (location.pathname === "/") showPackFilter(queryOfURL(location.search));
      else if (keyOfPackPath(location.pathname) !== null) showPackFilter({ q: "" });
    })
    .catch(say);
}

boot();
