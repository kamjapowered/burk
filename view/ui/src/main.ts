// main.ts: boots the app and routes it: / is the search (the bar over the
// grid, the search in the url), /a/<id> an asset. everything lives inside
// boot: bun bundles top-level names as globals, where one such as status
// would be window.status.
import { packs, search, type Asset, type Pack, type SearchQuery } from "./api";
import { countText, queryOfURL, renderChips, renderPackFilter, urlOfQuery } from "./bar";
import { h } from "./dom";
import { createGrid, type Viewport } from "./grid";

// PAGE is how many hits the grid asks for at a time.
const PAGE = 200;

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
  let listed: Pack[] = [];
  // shown counts the searches run: an answer for an older one is dropped.
  let shown = 0;

  // go shows the search q and puts it in the url, a new history entry.
  function go(q: SearchQuery): void {
    history.pushState(null, "", urlOfQuery(q));
    route();
  }

  function openAsset(a: Asset): void {
    history.pushState({ path: a.path }, "", `/a/${encodeURIComponent(a.id)}`);
    route();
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
      count.replaceChildren();
      return;
    }
    try {
      const first = await search({ ...q, limit: PAGE });
      if (mine !== shown) return;
      grid.show(first, (after) => search({ ...q, limit: PAGE, after: after === "" ? undefined : after }));
      grid.element.scrollTop = 0;
      count.replaceChildren(countText(first.total));
      await grid.update(viewOf());
    } catch (e) {
      if (mine === shown) say(e);
    }
  }

  function showSearch(): void {
    const q = queryOfURL(location.search);
    words.value = q.q;
    renderBar(q);
    screen.replaceChildren(message, grid.element);
    void runSearch(q);
  }

  function showAsset(id: string): void {
    shown++;
    const state: unknown = history.state;
    const path = typeof state === "object" && state !== null && "path" in state ? String(state.path) : id;
    screen.replaceChildren(h("section", { class: "asset" }, h("p", {}, path), h("p", { class: "message" }, "escape goes back")));
  }

  function route(): void {
    const asset = location.pathname.match(/^\/a\/([^/]+)$/);
    if (asset !== null) showAsset(decodeURIComponent(asset[1]));
    else showSearch();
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
  window.addEventListener("popstate", route);

  document.body.replaceChildren(h("header", {}, words, chips, packFilter, count), screen);
  route();
  if (location.pathname === "/") words.focus();
  packs()
    .then((p) => {
      listed = p;
      if (!location.pathname.startsWith("/a/")) renderBar(queryOfURL(location.search));
    })
    .catch(say);
}

boot();
