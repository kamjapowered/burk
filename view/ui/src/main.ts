// main.ts: boots the app and routes it (decisions/0033): / the assets
// (search.ts, side.ts), /a/<id> an asset expanded (asset_page.ts), /packs
// the packs (packs_view.ts), /export the bag (tray_page.ts), /shortlists
// and /shortlists/<name> (shortlists.ts, audition.ts), each titled
// (title.ts), the toolbar (header.ts) on all. each tab keeps its spot
// (grid_spot.ts); collapsing an asset is back on the grid it left. all
// lives inside boot: bun bundles top-level names as globals (status would
// be window.status).
import { packInfo, packs, search, type Asset, type Licence, type PackRow, type SearchQuery } from "./api";
import { renderAssetPage, type AssetPage } from "./asset_page";
import { assetOfPath, gridOfState, type StepState } from "./asset_step";
import type { AuditionPage } from "./audition";
import { createBag } from "./bag";
import { queryOfURL, renderPackToken, renderTabs, renderTagMark, urlOfQuery } from "./bar";
import { readAsset } from "./detail";
import { h } from "./dom";
import { createFindTyping } from "./find_typing";
import { createGrid, PAGE, viewOfGrid } from "./grid";
import { createSpots } from "./grid_spot";
import { createBar, type ViewName } from "./header";
import type { InspectorOptions } from "./inspector";
import { keyOfPackPath, kindOfPackSearch, queryOfPacks } from "./packs_query";
import { createPacksView } from "./packs_view";
import { scopedPath, type Scope } from "./scope";
import { createSearchPanel, tabsSlot } from "./search";
import { loadShortlistScreen } from "./shortlists";
import { createSide, sidebar } from "./side";
import { createThumbQueue } from "./thumb_queue";
import { baseName } from "./tile";
import { assetTitle, routeTitle, shortlistName } from "./title";
import { selectedIDs } from "./tray";
import { loadTray, renderTrayPage } from "./tray_page";

function boot(): void {
  const message = h("p", { class: "message" });
  const screen = h("main", { "data-zone": "inventory" });
  const page = h("div", { class: "page" });
  // assetPage is the asset expanded, auditionPage the shortlist shown, null
  // on any other view.
  let assetPage: AssetPage | null = null;
  let auditionPage: AuditionPage | null = null;
  const thumbs = createThumbQueue();
  const inBag = (id: string) => bag.has(id);
  const inspecting: InspectorOptions = { put: (id) => bag.toggle(id), inBag, follow, store: sessionStorage, thumbs, expand: openAsset };
  const side = createSide(inspecting, packInfo);
  const grid = createGrid({ thumbs, open: openAsset, counted: (total) => results.counted(total), chosen: side.choose, inBag });
  const bag = createBag((n) => {
    bar.countBag(n);
    grid.markBag();
    side.showBag();
    assetPage?.showBag();
  }, sessionStorage);
  const spots = createSpots(grid);
  const results = createSearchPanel(grid.element, (q) => follow(urlOfQuery({ ...q, q: bar.words.value })));
  const packsView = createPacksView({ follow, packInfo, confirmed });
  const typing = createFindTyping({
    here: () => location,
    show: (path, replace) => {
      history[replace ? "replaceState" : "pushState"]({ followed: true }, "", path);
      route(true);
    },
    path: (pathname, query, words) => scopedPath(bar.scope, pathname, query, words),
  });
  const bar = createBar({ find: (words) => typing.entered(words), typed: (words) => typing.typed(words), scoped, follow });
  // listing is /api/packs as last asked, listed its answer, [] until then.
  let listing = packs();
  let listed: PackRow[] = [];
  // shown counts the views shown: an answer for an older one is dropped.
  let shown = 0;
  // gridPage is the page (pathname and search) the grid holds the hits of,
  // "" when it holds none, gridCounts and gridTotal its counts.
  let gridPage = "";
  let gridCounts: Record<string, number> = {};
  let gridTotal = 0;

  // follow shows the app's page at path, a new history entry; its state
  // says it was reached in the app, so collapse may go back to where it was.
  function follow(path: string): void {
    history.pushState({ followed: true }, "", path);
    route(true);
  }

  const here = () => location.pathname + location.search;

  function openAsset(a: Asset): void {
    const state: StepState = { grid: gridPage };
    history.pushState(state, "", `/a/${encodeURIComponent(a.id)}`);
    route(false);
  }

  function collapse(): void {
    if (history.state !== null) history.back();
    else follow("/");
  }

  // confirmed is the packs once key's licence is, for every view: what was
  // asked before it is out of date.
  function confirmed(key: string, licence: Licence): PackRow[] {
    listed = listed.map((p) => (p.key === key ? { ...p, licence } : p));
    listing = Promise.resolve(listed);
    side.forgetPacks();
    return listed;
  }

  // scoped looks again for the words shown when all drops what narrows them.
  function scoped(scope: Scope): void {
    const words = bar.words.value;
    if (scope !== "all") return;
    const narrowed = location.pathname === "/packs" ? words !== "" : location.pathname === "/" && Object.keys(queryOfURL(location.search)).length > 1;
    if (narrowed) follow(urlOfQuery({ q: words }));
  }

  function say(e: unknown): void {
    const text = e instanceof Error ? e.message : String(e);
    if (assetPage !== null) assetPage.fail(text);
    else message.replaceChildren(text);
  }

  // lay puts a view's zones in the page: its tabs if any, its inventory, and
  // its sidebar unless the inventory's own element holds it.
  function lay(tabs: HTMLElement | null, inventory: HTMLElement | null, beside: HTMLElement | null): void {
    screen.replaceChildren(message, ...(inventory === null ? [] : [inventory]));
    page.replaceChildren(...(tabs === null ? [] : [tabs]), screen, ...(beside === null ? [] : [beside]));
  }

  function showTokens(): void {
    const q: SearchQuery = location.pathname === "/" ? queryOfURL(location.search) : { q: "" };
    const drop = (without: Partial<SearchQuery>) => follow(urlOfQuery({ ...q, q: bar.words.value, ...without }));
    const tokens: HTMLElement[] = [];
    if (q.pack !== undefined) {
      const key = q.pack;
      const name = listed.find((p) => p.key === key)?.name ?? baseName(key).replace(/\.zip$/i, "");
      tokens.push(renderPackToken(name, () => drop({ pack: undefined })));
    }
    if (q.tag !== undefined) tokens.push(renderTagMark(q.tag, () => drop({ tag: undefined })));
    bar.showTokens(tokens);
  }

  async function fillGrid(q: SearchQuery, mine: number): Promise<void> {
    const first = await search({ ...q, limit: PAGE });
    if (mine !== shown) return;
    grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
    const from = gridPage;
    gridPage = here();
    gridCounts = first.counts;
    gridTotal = first.total;
    results.showResults(q, first.counts, first.total);
    await spots.place(from, gridPage, q.kind, () => mine === shown);
  }

  function showSearch(fresh: boolean, mine: number): void {
    side.forgetPacks();
    const q = queryOfURL(location.search);
    if (bar.words.value !== q.q) bar.words.value = q.q;
    lay(results.tabs, results.panel, side.element);
    if (!fresh && gridPage !== "" && gridPage === here()) {
      results.showResults(q, gridCounts, gridTotal);
      side.choose(grid.selectedAsset);
      spots.back(gridPage).catch(say);
      return;
    }
    fillGrid(q, mine).catch((e: unknown) => {
      if (mine === shown) say(e);
    });
  }

  function showPacks(mine: number): void {
    const q = queryOfPacks(location.search);
    if (bar.words.value !== q.q) bar.words.value = q.q;
    const entered = !packsView.panel.isConnected;
    // what is known shows at once; entered again, the packs are asked again.
    if (listed.length > 0) packsView.show(listed, q);
    lay(packsView.tabs, packsView.panel, packsView.side);
    if (!entered) return;
    if (listed.length > 0) listing = packs();
    const asked = listing;
    asked.then((now) => {
      if (asked !== listing) return;
      const same = JSON.stringify(now) === JSON.stringify(listed) && packsView.tabs.firstChild !== null;
      listed = now;
      if (mine === shown && !same) packsView.show(now, q);
    }).catch((e: unknown) => {
      if (mine === shown) say(e);
    });
  }

  // expandedTabs are the kind tabs over an expanded asset, of the search it
  // was expanded from: its own tab collapses, another shows that kind.
  function expandedTabs(mine: number): HTMLElement {
    const from = gridOfState(history.state);
    const q = queryOfURL(from.slice(from.indexOf("?") + 1));
    const slot = tabsSlot();
    const draw = (counts: Record<string, number>) =>
      slot.replaceChildren(renderTabs(counts, q.kind, (kind) => (kind === q.kind ? collapse() : follow(urlOfQuery({ ...q, kind })))));
    if (from !== "" && from === gridPage) draw(gridCounts);
    else search({ ...q, limit: 1 }).then((r) => draw(r.counts)).catch((e: unknown) => {
      if (mine === shown) say(e);
    });
    return slot;
  }

  async function showAsset(id: string, mine: number): Promise<void> {
    bar.words.value = "";
    try {
      const [a, p] = await readAsset(id, grid.selectedAsset, side.packOf);
      if (mine !== shown) return;
      document.title = assetTitle(a);
      assetPage = renderAssetPage(a, p, inspecting, collapse);
      lay(expandedTabs(mine), assetPage.element, null);
    } catch (e) {
      if (mine !== shown) return;
      lay(null, null, sidebar());
      say(e);
    }
  }

  async function showTray(mine: number): Promise<void> {
    bar.words.value = "";
    lay(null, null, null);
    const tray = await loadTray(selectedIDs(sessionStorage), listing);
    if (mine === shown) lay(null, renderTrayPage(tray, { store: sessionStorage, changed: (ids) => bag.show(ids), follow }), null);
  }

  async function showShortlists(name: string | null, mine: number): Promise<void> {
    bar.words.value = "";
    lay(null, null, null);
    try {
      const loaded = await loadShortlistScreen(name, { follow, has: bag.has, toggle: bag.toggle, showBag: bag.show });
      if (mine !== shown) return loaded.audition?.leave();
      auditionPage = loaded.audition;
      lay(null, loaded.element, name === null ? sidebar() : null);
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  function showSettings(): void {
    bar.words.value = "";
    lay(null, h("div", { class: "panel frame" }, h("p", { class: "nothing" }, "burk reads ~/.config/burk/config.json")), sidebar());
  }

  function route(fresh: boolean): void {
    const { pathname } = location;
    const old = keyOfPackPath(pathname);
    if (old !== null) {
      history.replaceState(history.state, "", urlOfQuery({ q: "", pack: old, kind: kindOfPackSearch(location.search) }));
      return route(fresh);
    }
    const mine = ++shown;
    typing.end();
    spots.leave(gridPage, here());
    auditionPage?.leave();
    auditionPage = null;
    assetPage?.leave();
    assetPage = null;
    message.replaceChildren();
    document.title = routeTitle(pathname, location.search, listed, grid.selectedAsset);
    showTokens();
    const asset = assetOfPath(pathname);
    const views: Record<string, ViewName> = { "/packs": "packs", "/export": "bag", "/settings": "settings" };
    bar.showView(pathname.startsWith("/shortlists") ? "bag" : (views[pathname] ?? "assets"));
    // the sidebar's sound stops with the grid it is beside.
    if (pathname !== "/") side.choose(null);
    if (asset !== "") void showAsset(asset, mine);
    else if (pathname === "/packs") showPacks(mine);
    else if (pathname === "/export") void showTray(mine);
    else if (pathname === "/settings") showSettings();
    else if (pathname === "/shortlists") void showShortlists(null, mine);
    else if (pathname.startsWith("/shortlists/")) void showShortlists(shortlistName(pathname), mine);
    else showSearch(fresh, mine);
  }

  const redraw = () => void grid.update(viewOfGrid(grid.element)).catch(say);
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));

  document.body.replaceChildren(bar.element, page);
  bag.show(selectedIDs(sessionStorage));
  route(true);
  if (location.pathname === "/") bar.words.focus();
  listing.then((p) => {
    listed = p;
    showTokens();
  }).catch(say);
}

boot();
