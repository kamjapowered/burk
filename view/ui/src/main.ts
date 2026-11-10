// main.ts: boots the app and routes it: / the search (search.ts, side.ts),
// /a/<id> an asset (detail.ts), /p/<key> a pack (pack.ts; its grid the
// search of the pack alone, ?kind= its tab), /export the export screen (tray_page.ts),
// the bar (header.ts) on all. each tab keeps its spot (grid_spot.ts); back
// from an asset, the grid is the one left. everything lives inside boot: bun bundles
// top-level names as globals, where one such as status is window.status.
import { asset, packInfo, packs, search, type Asset, type Pack, type SearchQuery, type SearchResult } from "./api";
import { queryOfURL, renderPackFilter, urlOfQuery } from "./bar";
import { renderAssetPage, type AssetPage } from "./detail";
import { focusedKey, h } from "./dom";
import { createGrid, PAGE, viewOfGrid } from "./grid";
import { createSpots } from "./grid_spot";
import { createBar } from "./header";
import { createPackPage, keyOfPackPath, kindOfPackSearch, type PackPage } from "./pack";
import { createSearchPanel } from "./search";
import { createSide } from "./side";
import { addToSelection, removeFromSelection, selectedIDs } from "./tray";
import { loadTray, renderTrayPage } from "./tray_page";

function boot(): void {
  const message = h("p", { class: "message" });
  const screen = h("main", {});
  const page = h("div", { class: "page" });
  // player plays the selected audio slot on space: one <audio>, kept in the
  // page so it plays on while the selection moves.
  const player = h("audio", { class: "player", preload: "none" });
  let bag = new Set<string>();
  // assetPage is the asset shown, null on any other screen.
  let assetPage: AssetPage | null = null;
  // packPage is the pack page last drawn; shown while its element is in the page.
  let packPage: PackPage | null = null;
  const side = createSide({ open: openAsset, play, put: (a) => select(a.id), follow, packInfo, asset,
    pick: (id) => grid.selectID(id), takeOut: (id) => bagged(removeFromSelection(sessionStorage, id)) });
  const grid = createGrid({
    open: openAsset,
    counted: (total) => results.counted(total),
    chosen: (a) => side.choose(a),
    inBag: (id) => bag.has(id),
  });
  const spots = createSpots(grid);
  const results = createSearchPanel({ grid: grid.element, go, keys: (on) => side.showKeys(on) });
  const bar = createBar({ find: (words) => go({ ...queryOfURL(location.search), q: words }), follow });
  let listed: Pack[] = [];
  const listing = packs();
  // shown counts the screens shown: an answer for an older one is dropped.
  let shown = 0;
  // gridPage is the page (pathname and search) the grid holds the hits of,
  // "" when it holds none, gridCounts and gridTotal its counts.
  let gridPage = "";
  let gridCounts: Record<string, number> = {};
  let gridTotal = 0;

  // go shows the search q and puts it in the url, a new history entry.
  function go(q: SearchQuery): void {
    follow(urlOfQuery(q));
  }

  // follow shows the app's page at path, a new history entry; its state
  // says it was reached in the app, so escape may go back to where it was.
  function follow(path: string): void {
    history.pushState({ followed: true }, "", path);
    route(true);
  }

  function here(): string {
    return location.pathname + location.search;
  }

  function openAsset(a: Asset): void {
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

  function say(e: unknown): void {
    message.replaceChildren(e instanceof Error ? e.message : String(e));
  }

  function redraw(): void {
    grid.update(viewOfGrid(grid.element)).catch(say);
  }

  function showPackFilter(q: SearchQuery): void {
    bar.showPackFilter(renderPackFilter(listed, q.pack, (pack) => go({ ...q, pack })));
  }

  // fillGrid shows the first page of q (asked for unless given) in the
  // grid, for the screen mine, the search screen's results around it when
  // shownResults, at its tab's spot; the grid asks for the pages after it
  // as it scrolls.
  async function fillGrid(q: SearchQuery, mine: number, shownResults: boolean, given: SearchResult | null = null): Promise<void> {
    const first = given ?? (await search({ ...q, limit: PAGE }));
    if (mine !== shown) return;
    grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
    const from = gridPage;
    gridPage = here();
    gridCounts = first.counts;
    gridTotal = first.total;
    if (shownResults) results.showResults(q, first.counts, first.total);
    await spots.place(from, gridPage, q.kind, () => mine === shown);
  }

  // keptGrid says whether the grid holds this page's hits and may be shown
  // as it was left: fresh is false (back from an asset).
  function keptGrid(fresh: boolean): boolean {
    if (fresh || gridPage === "" || gridPage !== here()) return false;
    spots.back(gridPage).catch(say);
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
    screen.replaceChildren(message, results.tabs, results.panel);
    // the kept grid goes back in its panel before its scroll is set.
    if (!fresh && gridPage !== "" && gridPage === here()) results.showResults(q, gridCounts, gridTotal);
    if (keptGrid(fresh)) return;
    fillGrid(q, mine, true).catch((e: unknown) => {
      if (mine === shown) say(e);
    });
  }

  // showPack shows the pack with key (pack.ts), its grid kept as it was
  // left as showSearch keeps it.
  async function showPack(key: string, fresh: boolean): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    // a tab switch keeps the page and its side; tabs, count and grid change.
    const same = packPage !== null && packPage.key === key && packPage.element.isConnected;
    if (!same) {
      page.replaceChildren(screen);
      screen.replaceChildren(message);
    }
    try {
      const q: SearchQuery = { q: "", pack: key, kind: kindOfPackSearch(location.search) };
      const kept = !fresh && gridPage !== "" && gridPage === here();
      const [info, all, first] = await Promise.all([same ? null : packInfo(key), listing, kept ? null : search({ ...q, limit: PAGE })]);
      if (mine !== shown) return;
      const { counts, total } = first ?? { counts: gridCounts, total: gridTotal };
      if (info === null) packPage?.showSearch(counts, total, q.kind);
      else {
        packPage = createPackPage(info, all, { grid: grid.element, follow, counts, total, kind: q.kind });
        screen.replaceChildren(message, packPage.element);
      }
      if (keptGrid(fresh)) return;
      await fillGrid(q, mine, false, first);
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  // showAsset shows the asset id and its pack, or the server's error.
  async function showAsset(id: string): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    try {
      const a = await asset(id);
      const p = await packInfo(a.pack).catch(() => null);
      if (mine !== shown) return;
      assetPage = renderAssetPage(a, p, { put: select, follow });
      screen.replaceChildren(assetPage.element);
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  // showTray shows the export screen: the bag's assets, the games.
  async function showTray(): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    const tray = await loadTray(selectedIDs(sessionStorage), listing);
    if (mine !== shown) return;
    screen.replaceChildren(renderTrayPage(tray, { store: sessionStorage, changed: bagged, follow }));
  }

  // route shows the screen of the url; fresh runs its search again even
  // when the grid holds it.
  function route(fresh: boolean): void {
    spots.leave(gridPage, here());
    assetPage?.leave();
    assetPage = null;
    const asset = location.pathname.match(/^\/a\/([^/]+)$/);
    const pack = keyOfPackPath(location.pathname);
    if (asset !== null) void showAsset(decodeURIComponent(asset[1]));
    else if (pack !== null) void showPack(pack, fresh);
    else if (location.pathname === "/export") void showTray();
    else showSearch(fresh);
  }

  // back leaves an asset, a pack or the export screen: to the page it was reached from in the
  // app, or else to /.
  function back(): void {
    if (history.state !== null) history.back();
    else follow("/");
  }

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || focusedKey(e)) return;
    if (location.pathname.startsWith("/a/")) {
      if (e.key === "Escape") back();
      else if (assetPage === null || !assetPage.key(e.key)) return;
      e.preventDefault();
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      bar.words.focus();
      return;
    }
    if (e.key === "Escape" && (location.pathname === "/export" || keyOfPackPath(location.pathname) !== null)) {
      e.preventDefault();
      back();
      return;
    }
    if (location.pathname === "/export") return;
    // the keys act on the selected slot, or on what the chosen panel shows
    // with none selected: a bag slot the grid lacks.
    const a = grid.selectedAsset ?? side.shown;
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
    if (e.key === "Enter" && grid.selected < 0 && a !== null) openAsset(a);
    else if (!grid.key(e.key)) return;
    e.preventDefault();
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
