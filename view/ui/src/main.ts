// main.ts: boots the app and routes it: / the search (search.ts, side.ts),
// /a/<id> an asset (detail.ts), /p/<key> a pack (pack.ts; ?kind= its tab),
// /shortlists and /shortlists/<name> (shortlists.ts, audition.ts),
// /export the export screen (tray_page.ts), each titled (title.ts), the bar
// (header.ts, find typed into: find_typing.ts) on all. each tab keeps its
// spot (grid_spot.ts); back from an asset, the grid is the one left, on the
// asset ← and → stepped to (asset_step.ts). all lives inside boot: bun
// bundles top-level names as globals (status would be window.status).
import { asset, packInfo, packs, search, type Asset, type Pack, type SearchQuery, type SearchResult } from "./api";
import { assetOfPath, createStepper, type StepState } from "./asset_step";
import { type AuditionPage } from "./audition";
import { createBag } from "./bag";
import { queryOfURL, renderPackFilter, urlOfQuery } from "./bar";
import { readAsset, renderAssetPage, type AssetPage } from "./detail";
import { h } from "./dom";
import { createFindTyping } from "./find_typing";
import { createGrid, PAGE, viewOfGrid } from "./grid";
import { createGridPlayer } from "./grid_player";
import { createSpots } from "./grid_spot";
import { createBar } from "./header";
import { createPackPage, keyOfPackPath, kindOfPackSearch, type PackPage, packPath } from "./pack";
import { listenScreenKeys } from "./screen_keys";
import { createSearchPanel } from "./search";
import { loadShortlistScreen, shortlistCount } from "./shortlists";
import { createSide } from "./side";
import { createThumbQueue } from "./thumb_queue";
import { assetTitle, routeTitle, shortlistName, titled } from "./title";
import { selectedIDs } from "./tray";
import { loadTray, renderTrayPage } from "./tray_page";

function boot(): void {
  const message = h("p", { class: "message" });
  const screen = h("main", {});
  const page = h("div", { class: "page" });
  // assetPage is the asset shown, null on any other screen.
  let assetPage: AssetPage | null = null;
  let auditionPage: AuditionPage | null = null;
  // packPage is the pack page last drawn; shown while its element is in the page.
  let packPage: PackPage | null = null;
  const inBag = (id: string) => bag.has(id);
  const player = createGridPlayer((id) => side.playing(id), say);
  const side = createSide({ open: openAsset, play: (a) => player.play(a), put: (a) => bag.toggle(a.id), inBag, follow, packInfo, asset,
    pick: (id) => grid.selectID(id), takeOut: (id) => bag.takeOut(id), putPicked: (as) => bag.togglePicked(as.map((a) => a.id)) });
  const thumbs = createThumbQueue();
  const grid = createGrid({
    thumbs,
    open: openAsset,
    counted: (total) => results.counted(total),
    chosen: (a) => {
      side.choose(a);
      bag.showVerb(a);
    },
    picked: (as) => {
      side.showPicked(as);
      bag.showVerb();
    },
    inBag,
  });
  const bag = createBag({ counted: (n) => bar.countBag(n), side, grid, packPage: () => packPage, assetPage: () => assetPage }, sessionStorage);
  const stepper = createStepper({ grid, gridPage: () => gridPage, show: () => route(false), failed: say });
  const spots = createSpots(grid);
  const results = createSearchPanel({ grid: grid.element, go: (q) => go({ ...q, q: bar.words.value }), keys: (on) => side.showKeys(on) });
  const typing = createFindTyping({ here: () => location, show: (path, replace) => {
    history[replace ? "replaceState" : "pushState"]({ followed: true }, "", path);
    route(true);
  } });
  const bar = createBar({ find: (words) => typing.entered(words), typed: (words) => typing.typed(words), follow });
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
    const state: StepState = { grid: gridPage };
    history.pushState(state, "", `/a/${encodeURIComponent(a.id)}`);
    route(false);
  }

  function say(e: unknown): void {
    const text = e instanceof Error ? e.message : String(e);
    if (assetPage !== null) assetPage.fail(text);
    else message.replaceChildren(text);
  }

  function redraw(): void {
    grid.update(viewOfGrid(grid.element)).catch(say);
  }

  function toUnreadable(key: string | undefined): boolean {
    if (key === undefined || !listed.some((p) => p.key === key && p.error !== undefined)) return false;
    history.replaceState(history.state, "", packPath(key));
    route(true);
    return true;
  }

  function showPackFilter(q: SearchQuery): void {
    bar.showPackFilter(renderPackFilter(listed, q.pack, (pack) => go({ ...q, q: bar.words.value, pack })));
  }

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

  function keptGrid(fresh: boolean): boolean {
    if (fresh || gridPage === "" || gridPage !== here()) return false;
    grid.collapse();
    spots.back(gridPage).catch(say);
    return true;
  }

  function showSearch(fresh: boolean): void {
    if (toUnreadable(queryOfURL(location.search).pack)) return;
    const mine = ++shown;
    message.replaceChildren();
    side.forgetPacks();
    const q = queryOfURL(location.search);
    if (bar.words.value !== q.q) bar.words.value = q.q;
    showPackFilter(q);
    results.showMark(q);
    page.replaceChildren(screen, side.element);
    screen.replaceChildren(message, results.tabs, results.panel);
    if (!fresh && gridPage !== "" && gridPage === here()) results.showResults(q, gridCounts, gridTotal);
    if (keptGrid(fresh)) return;
    fillGrid(q, mine, true).catch((e: unknown) => {
      if (mine === shown) say(e);
    });
  }

  async function showPack(key: string, fresh: boolean): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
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
      const name = info?.name ?? all.find((p) => p.key === key)?.name;
      if (name !== undefined) document.title = titled(name);
      if (info === null) packPage?.showSearch(counts, total, q.kind);
      else {
        packPage = createPackPage(info, all, { grid: grid.element, follow, counts, total, kind: q.kind });
        screen.replaceChildren(message, packPage.element);
        bag.showVerb();
      }
      if (keptGrid(fresh)) return;
      await fillGrid(q, mine, false, first);
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  async function showAsset(id: string): Promise<void> {
    const mine = ++shown;
    showPackFilter({ q: "" });
    if (screen.firstElementChild?.matches("section.asset") !== true) {
      message.replaceChildren();
      page.replaceChildren(screen);
      screen.replaceChildren(message);
    }
    try {
      const [a, p] = await readAsset(id, grid.selectedAsset, (key) => side.packOf(key));
      if (mine !== shown) return;
      document.title = assetTitle(a);
      assetPage = renderAssetPage(a, p, { put: (id) => bag.toggle(id), follow, inBag: inBag(a.id), steps: stepper.steps(a.id), store: sessionStorage, thumbs });
      screen.replaceChildren(assetPage.element);
    } catch (e) {
      if (mine !== shown) return;
      screen.replaceChildren(message);
      say(e);
    }
  }

  async function showTray(): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    const tray = await loadTray(selectedIDs(sessionStorage), listing);
    if (mine !== shown) return;
    screen.replaceChildren(renderTrayPage(tray, { store: sessionStorage, changed: (ids) => bag.show(ids), follow }));
  }

  const countShortlists = () => { void shortlistCount().then((n) => bar.countShortlists(n)).catch(say); };
  async function showShortlists(name: string | null): Promise<void> {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    try {
      const loaded = await loadShortlistScreen(name, { follow, has: bag.has, toggle: bag.toggle, showBag: bag.show, counted: countShortlists });
      if (mine !== shown) { loaded.audition?.leave(); return; }
      auditionPage = loaded.audition;
      screen.replaceChildren(loaded.element);
    } catch (e) { if (mine === shown) say(e); }
  }

  function route(fresh: boolean): void {
    typing.end();
    spots.leave(gridPage, here());
    auditionPage?.leave();
    auditionPage = null;
    assetPage?.leave();
    assetPage = null;
    document.title = routeTitle(location.pathname, location.search, listed, grid.selectedAsset);
    const asset = assetOfPath(location.pathname);
    const pack = keyOfPackPath(location.pathname);
    if (location.pathname === "/shortlists") void showShortlists(null);
    else if (location.pathname.startsWith("/shortlists/")) void showShortlists(shortlistName(location.pathname));
    else if (asset !== "") void showAsset(asset);
    else if (pack !== null) void showPack(pack, fresh);
    else if (location.pathname === "/export") void showTray();
    else showSearch(fresh);
  }

  function back(): void {
    if (history.state !== null) history.back();
    else follow("/");
  }

  listenScreenKeys({ grid, side, bag, stepper, assetPage: () => assetPage, auditionPage: () => auditionPage, find: bar.words, play: (a) => player.play(a), open: openAsset, back });
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));

  document.body.replaceChildren(bar.element, page, player.element);
  bag.show(selectedIDs(sessionStorage));
  route(true);
  countShortlists();
  if (location.pathname === "/") bar.words.focus();
  listing
    .then((p) => {
      listed = p;
      bar.showPacks(p);
      if (location.pathname === "/") {
        const q = queryOfURL(location.search);
        if (!toUnreadable(q.pack)) showPackFilter(q);
      }
      else if (keyOfPackPath(location.pathname) !== null || location.pathname.startsWith("/shortlists")) showPackFilter({ q: "" });
    })
    .catch(say);
}

boot();
