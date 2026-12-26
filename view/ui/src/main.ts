// main.ts: boots the app and routes it (decisions/0033): / the assets
// (search.ts, side.ts), /a/<id> an asset expanded (asset_page.ts), /packs
// the packs (packs_view.ts), /bag, /export and /shortlists the bag
// (bag_view.ts), each titled (title.ts), the toolbar (header.ts) on all. each tab keeps its spot
// (grid_spot.ts); collapsing an asset is back on the grid it left. all
// lives inside boot: bun bundles top-level names as globals (status would
// be window.status).
import { packInfo, packs, search, tagsOfQuery, type Asset, type Licence, type PackRow, type SearchQuery } from "./api";
import { renderAssetPage, type AssetPage } from "./asset_page";
import { assetOfPath, gridOfState, type StepState } from "./asset_step";
import { createBag } from "./bag";
import { bagTabOf, createBagView, type BagTab } from "./bag_view";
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
import { createSide, sidebar } from "./side";
import { settings, type Settings } from "./api";
import { applyTheme, createSettingsView } from "./settings_view";
import { createThumbQueue } from "./thumb_queue";
import { createTrimDefault } from "./trim_default";
import { baseName } from "./tile";
import { assetTitle, routeTitle } from "./title";
import { createToaster } from "./toast";
import { selectedIDs } from "./tray";
import { createWaveQueue } from "./wave_queue";

function boot(): void {
  const toaster = createToaster();
  const initialTheme = document.documentElement.dataset.theme;
  let savedTheme = initialTheme === "dark" || initialTheme === "light" ? initialTheme : "system";
  const trim = createTrimDefault();
  let savedHideDotfiles: boolean | undefined;
  const remember = (s: Settings) => {
    savedTheme = s.theme;
    trim.set(s.strip_audio_silence ?? false);
    const hide = s.hide_dotfiles ?? false;
    if (savedHideDotfiles !== undefined && savedHideDotfiles !== hide) {
      forgetIndexedViews();
      if (location.pathname !== "/settings") route(true);
    }
    savedHideDotfiles = hide;
  };
  const settingsView = createSettingsView(remember, toaster.error);
  void settings().then((s) => { remember(s); if (location.pathname !== "/settings") applyTheme(savedTheme); }).catch(() => undefined);
  const screen = h("main", { "data-zone": "inventory" });
  const page = h("div", { class: "page" });
  // assetPage is the asset expanded, null on any other view.
  let assetPage: AssetPage | null = null;
  const thumbs = createThumbQueue();
  const waves = createWaveQueue();
  const inBag = (id: string) => bag.has(id);
  const inspecting: InspectorOptions = { put: (id) => bag.toggle(id), inBag, follow, store: sessionStorage, thumbs, waves, trim, expand: openAsset, tagsChanged: refreshCounts, failed: toaster.error };
  const side = createSide(inspecting, packInfo);
  const grid = createGrid({ thumbs, waves, open: openAsset, counted: (total) => results.counted(total), chosen: side.choose, inBag });
  const bag = createBag((n) => {
    bar.countBag(n);
    grid.markBag();
    side.showBag();
    assetPage?.showBag();
    bagView.showBag();
  }, sessionStorage);
  const bagView = createBagView({ store: sessionStorage, changed: (ids) => bag.show(ids), inspecting, packInfo });
  const spots = createSpots(grid);
  const results = createSearchPanel(grid.element, (q) => follow(urlOfQuery({ ...q, q: bar.words.value })));
  const packsView = createPacksView({ follow, packInfo, confirmed, failed: toaster.error });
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
  // "" when it holds none, gridCounts, gridTagCounts and gridTotal its counts.
  // allTotals caches the distinct all-tab total per base query (without kind)
  // so switching to a kind tab never double-counts multi-kind assets.
  let gridPage = "";
  let gridCounts: Record<string, number> = {};
  let gridTagCounts: Record<string, number> = {};
  let gridTotal = 0;
  const baseKey = (q: SearchQuery) => urlOfQuery({ ...q, kind: undefined });
  const allTotals = new Map<string, number>();

  // A filter rebuild invalidates cached counts, hits and packs, including
  // the grid a back navigation could otherwise restore.
  function forgetIndexedViews(): void {
    gridPage = "";
    allTotals.clear();
    const empty = { total: 0, counts: {}, hits: [] };
    grid.show(empty, async () => empty);
    results.showResults({ q: "" }, {}, {}, 0);
    listed = [];
    packsView.show([], queryOfPacks(""));
    listing = packs();
    void listing.catch(say);
    side.forgetPacks();
  }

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
    toaster.error(text);
  }

  // lay puts a view's zones in the page: its tabs if any, its inventory, and
  // its sidebar unless the inventory's own element holds it.
  function lay(tabs: HTMLElement | null, inventory: HTMLElement | null, beside: HTMLElement | null): void {
    screen.replaceChildren(...(inventory === null ? [] : [inventory]));
    page.replaceChildren(...(tabs === null ? [] : [tabs]), screen, ...(beside === null ? [] : [beside]));
  }

  function showTokens(): void {
    const q: SearchQuery = location.pathname === "/" ? queryOfURL(location.search) : { q: "" };
    const activeTags = tagsOfQuery(q);
    const drop = (without: Partial<SearchQuery>) => follow(urlOfQuery({ ...q, q: bar.words.value, ...without }));
    const tokens: HTMLElement[] = [];
    if (q.pack !== undefined) {
      const key = q.pack;
      const name = listed.find((p) => p.key === key)?.name ?? baseName(key).replace(/\.zip$/i, "");
      tokens.push(renderPackToken(name, () => drop({ pack: undefined })));
    }
    for (const tag of activeTags) {
      const rest = activeTags.filter((t) => t !== tag);
      tokens.push(renderTagMark(tag, () => drop({ tag: undefined, tags: rest.length > 0 ? rest : undefined })));
    }
    bar.showTokens(tokens);
  }

  function refreshCounts(): void {
    allTotals.clear();
    if (location.pathname !== "/") {
      gridPage = "";
      return;
    }
    const mine = shown;
    const q = queryOfURL(location.search);
    void search({ ...q, limit: 1 }).then((r) => {
      if (mine !== shown || location.pathname !== "/") return;
      gridCounts = r.counts;
      gridTagCounts = r.tag_counts ?? {};
      gridTotal = r.total;
      if (q.kind === undefined) allTotals.set(baseKey(q), r.total);
      const allCount = q.kind === undefined ? r.total : allTotals.get(baseKey(q));
      results.showCounts(q, gridCounts, gridTagCounts, gridTotal, allCount);
    }).catch(() => undefined);
  }

  async function fillGrid(q: SearchQuery, mine: number): Promise<void> {
    const first = await search({ ...q, limit: PAGE });
    if (mine !== shown) return;
    grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
    const from = gridPage;
    gridPage = here();
    gridCounts = first.counts;
    gridTagCounts = first.tag_counts ?? {};
    gridTotal = first.total;
    if (q.kind === undefined) allTotals.set(baseKey(q), first.total);
    const allCount = q.kind === undefined ? first.total : allTotals.get(baseKey(q));
    results.showResults(q, first.counts, first.tag_counts, first.total, allCount);
    await spots.place(from, gridPage, q.kind, () => mine === shown);
  }

  function showSearch(fresh: boolean, mine: number): void {
    side.forgetPacks();
    const q = queryOfURL(location.search);
    if (bar.words.value !== q.q) bar.words.value = q.q;
    lay(results.tabs, results.panel, side.element);
    if (!fresh && gridPage !== "" && gridPage === here()) {
      const allCount = q.kind === undefined ? gridTotal : allTotals.get(baseKey(q));
      results.showResults(q, gridCounts, gridTagCounts, gridTotal, allCount);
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
    const draw = (counts: Record<string, number>, total?: number) => {
      if (q.kind === undefined && total !== undefined) allTotals.set(baseKey(q), total);
      const allCount = q.kind === undefined ? total : allTotals.get(baseKey(q));
      slot.replaceChildren(renderTabs(counts, q.kind, (kind) => (kind === q.kind ? collapse() : follow(urlOfQuery({ ...q, kind }))), allCount));
    };
    if (from !== "" && from === gridPage) draw(gridCounts, gridTotal);
    else search({ ...q, limit: 1 }).then((r) => draw(r.counts, r.total)).catch((e: unknown) => {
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

  function showBagTab(tab: BagTab): void {
    bar.words.value = "";
    const zones = bagView.show(tab);
    lay(bagView.tabs, zones.panel, zones.side);
  }

  function showSettings(): void {
    bar.words.value = "";
    settingsView.load();
    lay(null, settingsView.panel, settingsView.side);
  }

  function route(fresh: boolean): void {
    const { pathname } = location;
    if (pathname !== "/settings") applyTheme(savedTheme);
    const old = keyOfPackPath(pathname);
    if (old !== null) {
      history.replaceState(history.state, "", urlOfQuery({ q: "", pack: old, kind: kindOfPackSearch(location.search) }));
      return route(fresh);
    }
    // a shortlist has no page of its own: it is a group of to review.
    if (pathname.startsWith("/shortlists/")) {
      history.replaceState(history.state, "", "/shortlists");
      return route(fresh);
    }
    const mine = ++shown;
    typing.end();
    spots.leave(gridPage, here());
    bagView.leave();
    assetPage?.leave();
    assetPage = null;
    document.title = routeTitle(pathname, location.search, listed, grid.selectedAsset);
    showTokens();
    const asset = assetOfPath(pathname);
    const bagTab = bagTabOf(pathname);
    const views: Record<string, ViewName> = { "/packs": "packs", "/settings": "settings" };
    bar.showView(bagTab !== null ? "bag" : (views[pathname] ?? "assets"));
    // the sidebar's sound stops with the grid it is beside.
    if (pathname !== "/") side.choose(null);
    if (asset !== "") void showAsset(asset, mine);
    else if (pathname === "/packs") showPacks(mine);
    else if (bagTab !== null) showBagTab(bagTab);
    else if (pathname === "/settings") showSettings();
    else showSearch(fresh, mine);
  }

  const redraw = () => void grid.update(viewOfGrid(grid.element)).catch(say);
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));

  document.body.replaceChildren(bar.element, page, toaster.element);
  bag.show(selectedIDs(sessionStorage));
  route(true);
  if (location.pathname === "/") bar.words.focus();
  const asked = listing;
  asked.then((p) => {
    if (asked !== listing) return;
    listed = p;
    showTokens();
  }).catch(say);
}

boot();
