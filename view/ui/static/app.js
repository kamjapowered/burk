// view/ui/src/api.ts
var KINDS = ["image", "audio", "font", "model", "archive", "other"];

class StaleCursor extends Error {
}
async function search(query) {
  const params = new URLSearchParams({ q: query.q });
  if (query.kind !== undefined)
    params.set("kind", query.kind);
  if (query.pack !== undefined)
    params.set("pack", query.pack);
  if (query.limit !== undefined)
    params.set("limit", String(query.limit));
  if (query.after !== undefined)
    params.set("after", query.after);
  const res = await fetch(`/api/search?${params}`);
  if (res.status === 409)
    throw new StaleCursor(await errorOf(res));
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
async function packs() {
  const res = await fetch("/api/packs");
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
async function errorOf(res) {
  try {
    const body = await res.json();
    if (typeof body.error === "string" && body.error !== "")
      return body.error;
  } catch {}
  return `${res.status} ${res.statusText}`;
}

// view/ui/src/dom.ts
function h(tag, attrs, ...children) {
  const entries = Object.entries(attrs);
  for (const [name, value] of entries) {
    const listener = name.toLowerCase().startsWith("on");
    if (listener && typeof value !== "function")
      throw new Error(`h(${tag}): attr ${name} is an on- attr, its value must be a function`);
    if (!listener && typeof value === "function")
      throw new Error(`h(${tag}): attr ${name} is a function, only on- attrs may be`);
  }
  const el = document.createElement(tag);
  for (const [name, value] of entries) {
    if (typeof value === "function")
      el.addEventListener(name.slice(2).toLowerCase(), value);
    else
      el.setAttribute(name, value);
  }
  for (const child of children) {
    el.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return el;
}

// view/ui/src/bar.ts
function queryOfURL(search) {
  const params = new URLSearchParams(search);
  const q = { q: params.get("q") ?? "" };
  const kind = params.get("kind") ?? "";
  const pack = params.get("pack") ?? "";
  if (kind !== "")
    q.kind = kind;
  if (pack !== "")
    q.pack = pack;
  return q;
}
function urlOfQuery(q) {
  const params = new URLSearchParams({ q: q.q });
  if (q.kind !== undefined && q.kind !== "")
    params.set("kind", q.kind);
  if (q.pack !== undefined && q.pack !== "")
    params.set("pack", q.pack);
  return `/?${params}`;
}
function countText(total) {
  return `${total} ${total === 1 ? "asset" : "assets"}`;
}
function renderChips(selected, pick) {
  return h("div", { class: "chips" }, ...KINDS.map((kind) => h("button", {
    type: "button",
    class: "chip",
    "data-kind": kind,
    "aria-pressed": kind === selected ? "true" : "false",
    onclick: () => pick(kind === selected ? undefined : kind)
  }, kind)));
}
function renderPackFilter(packs, selected, pick) {
  const option = (value, text) => h("option", value === (selected ?? "") ? { value, selected: "" } : { value }, text);
  const select = h("select", {
    class: "pack-filter",
    "aria-label": "pack",
    onchange: () => pick(select.value === "" ? undefined : select.value)
  }, option("", "every pack"), ...packs.map((p) => option(p.key, p.name)));
  return select;
}

// view/ui/src/tile.ts
function durationText(ms) {
  if (ms < 60000)
    return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function baseName(path) {
  return path.slice(path.lastIndexOf("/") + 1);
}
function extension(name) {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}
function faceOf(a, name) {
  switch (a.kind) {
    case "image": {
      const img = h("img", {
        src: `/thumb/${a.id}`,
        alt: "",
        draggable: "false",
        onerror: () => img.replaceWith(document.createTextNode(extension(name) || a.kind))
      });
      return img;
    }
    case "audio":
      if (a.duration_ms !== undefined)
        return document.createTextNode(durationText(a.duration_ms));
      break;
    case "font":
      return document.createTextNode("Aa");
  }
  return document.createTextNode(extension(name) || a.kind);
}
function renderTile(a, index) {
  const name = baseName(a.path);
  return h("div", { class: "tile", "data-id": a.id, "data-index": String(index), "data-kind": a.kind, title: a.path }, h("div", { class: "face" }, faceOf(a, name)), h("div", { class: "name" }, name));
}

// view/ui/src/grid.ts
var TILES = { width: 128, height: 160, gap: 8 };
var OVERSCAN = 2;
var AHEAD = 6;
function columnsFor(width, t) {
  return Math.max(1, Math.floor((width + t.gap) / (t.width + t.gap)));
}
function rowCount(count, columns) {
  return Math.ceil(count / columns);
}
function totalHeight(count, columns, t) {
  return rowCount(count, columns) * (t.height + t.gap);
}
function visibleRows(scrollTop, viewHeight, rows, t, overscan) {
  const row = t.height + t.gap;
  const end = Math.min(rows, Math.ceil((scrollTop + viewHeight) / row) + overscan);
  const first = Math.max(0, Math.floor(scrollTop / row) - overscan);
  return { first: Math.min(first, end), end };
}
function tileAt(index, columns, t) {
  return { x: index % columns * (t.width + t.gap), y: Math.floor(index / columns) * (t.height + t.gap) };
}
function needsPage(rows, columns, loaded, total, ahead) {
  return loaded < total && (rows.end + ahead) * columns >= loaded;
}
var ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
function moveSelection(index, key, columns, count) {
  if (count === 0 || !ARROWS.has(key))
    return index;
  if (index < 0)
    return 0;
  const step = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : key === "ArrowUp" ? -columns : columns;
  const to = index + step;
  return to >= 0 && to < count ? to : index;
}
function scrollToShow(index, columns, scrollTop, viewHeight, t) {
  const top = tileAt(index, columns, t).y;
  const bottom = top + t.height;
  if (top < scrollTop)
    return top;
  if (bottom > scrollTop + viewHeight)
    return bottom - viewHeight;
  return scrollTop;
}
function createGrid(opts) {
  const tiles = opts.tiles ?? TILES;
  const overscan = opts.overscan ?? OVERSCAN;
  const ahead = opts.ahead ?? AHEAD;
  const rows = h("div", { class: "grid-rows" });
  const element = h("div", { class: "grid" }, rows);
  let hits = [];
  let total = 0;
  let cursor;
  let fetchPage = () => Promise.reject(new Error("no search shown"));
  let search = 0;
  let fetching = null;
  let view = { scrollTop: 0, width: 0, height: 0 };
  let selected = -1;
  let drawnColumns = 0;
  const drawn = new Map;
  function columns() {
    return columnsFor(view.width, tiles);
  }
  function mark(el, on) {
    el.setAttribute("class", on ? "tile selected" : "tile");
    el.setAttribute("aria-selected", on ? "true" : "false");
  }
  function clear() {
    for (const el of drawn.values())
      el.remove();
    drawn.clear();
  }
  function draw() {
    const cols = columns();
    if (cols !== drawnColumns) {
      clear();
      drawnColumns = cols;
    }
    rows.style.height = `${totalHeight(hits.length, cols, tiles)}px`;
    const range = visibleRows(view.scrollTop, view.height, rowCount(hits.length, cols), tiles, overscan);
    const first = range.first * cols;
    const end = Math.min(range.end * cols, hits.length);
    for (const [i, el] of drawn) {
      if (i < first || i >= end) {
        el.remove();
        drawn.delete(i);
      }
    }
    for (let i = first;i < end; i++) {
      if (drawn.has(i))
        continue;
      const el = renderTile(hits[i], i);
      const at = tileAt(i, cols, tiles);
      el.style.left = `${at.x}px`;
      el.style.top = `${at.y}px`;
      const index = i;
      el.addEventListener("click", () => select(index));
      if (i === selected)
        mark(el, true);
      rows.appendChild(el);
      drawn.set(i, el);
    }
    return range;
  }
  function select(index) {
    const was = drawn.get(selected);
    if (was !== undefined)
      mark(was, false);
    selected = index >= 0 && index < hits.length ? index : -1;
    const now = drawn.get(selected);
    if (now !== undefined)
      mark(now, true);
  }
  async function fetchNext(after) {
    const mine = search;
    try {
      let restart = false;
      const page = await fetchPage(after).catch((e) => {
        if (!(e instanceof StaleCursor) || mine !== search)
          throw e;
        restart = true;
        return fetchPage("");
      });
      if (mine !== search)
        return;
      if (restart)
        clear();
      hits = restart ? page.hits.slice() : hits.concat(page.hits);
      if (selected >= hits.length)
        selected = -1;
      total = page.total;
      opts.counted?.(total);
      cursor = page.hits.length > 0 ? page.next : undefined;
    } finally {
      if (mine === search)
        fetching = null;
    }
  }
  async function update(v) {
    view = v;
    const mine = search;
    const range = draw();
    if (fetching !== null) {
      await fetching;
      return;
    }
    if (cursor === undefined || !needsPage(range, columns(), hits.length, total, ahead))
      return;
    fetching = fetchNext(cursor);
    await fetching;
    if (mine === search)
      await update(view);
  }
  return {
    element,
    get selected() {
      return selected;
    },
    show(first, next) {
      search++;
      fetching = null;
      clear();
      hits = first.hits.slice();
      total = first.total;
      cursor = first.next;
      fetchPage = next;
      selected = -1;
    },
    update,
    select,
    key(key) {
      if (key === "Enter") {
        if (selected < 0)
          return false;
        opts.open(hits[selected]);
        return true;
      }
      if (!ARROWS.has(key) || hits.length === 0)
        return false;
      const cols = columns();
      select(moveSelection(selected, key, cols, hits.length));
      const top = scrollToShow(selected, cols, view.scrollTop, view.height, tiles);
      if (top !== view.scrollTop) {
        element.scrollTop = top;
        view = { ...view, scrollTop: top };
        draw();
      }
      return true;
    }
  };
}

// view/ui/src/main.ts
var PAGE = 200;
function boot() {
  const count = h("p", { class: "count" });
  const grid = createGrid({ open: openAsset, counted: (total) => count.replaceChildren(countText(total)) });
  const words = h("input", {
    type: "search",
    placeholder: "search: door*, footstep wav",
    "aria-label": "search",
    onkeydown: (e) => {
      if (e instanceof KeyboardEvent && e.key === "Enter")
        go({ ...queryOfURL(location.search), q: words.value });
    }
  });
  const chips = h("div", {});
  const packFilter = h("div", {});
  const message = h("p", { class: "message" });
  const screen = h("main", {});
  let listed = [];
  let shown = 0;
  function go(q) {
    history.pushState(null, "", urlOfQuery(q));
    route();
  }
  function openAsset(a) {
    history.pushState({ path: a.path }, "", `/a/${encodeURIComponent(a.id)}`);
    route();
  }
  function viewOf() {
    const rows = grid.element.firstElementChild;
    return {
      scrollTop: grid.element.scrollTop,
      width: rows instanceof HTMLElement ? rows.clientWidth : grid.element.clientWidth,
      height: grid.element.clientHeight
    };
  }
  function say(e) {
    message.replaceChildren(e instanceof Error ? e.message : String(e));
  }
  function redraw() {
    grid.update(viewOf()).catch(say);
  }
  function renderBar(q) {
    chips.replaceChildren(renderChips(q.kind, (kind) => go({ ...q, kind })));
    packFilter.replaceChildren(renderPackFilter(listed, q.pack, (pack) => go({ ...q, pack })));
  }
  async function runSearch(q) {
    const mine = ++shown;
    message.replaceChildren();
    if (q.q.trim() === "") {
      grid.show({ total: 0, hits: [] }, () => Promise.reject(new Error("no search")));
      count.replaceChildren();
      return;
    }
    try {
      const first = await search({ ...q, limit: PAGE });
      if (mine !== shown)
        return;
      grid.show(first, (after) => search({ ...q, limit: PAGE, after: after === "" ? undefined : after }));
      grid.element.scrollTop = 0;
      count.replaceChildren(countText(first.total));
      await grid.update(viewOf());
    } catch (e) {
      if (mine === shown)
        say(e);
    }
  }
  function showSearch() {
    const q = queryOfURL(location.search);
    words.value = q.q;
    renderBar(q);
    screen.replaceChildren(message, grid.element);
    runSearch(q);
  }
  function showAsset(id) {
    shown++;
    const state = history.state;
    const path = typeof state === "object" && state !== null && "path" in state ? String(state.path) : id;
    screen.replaceChildren(h("section", { class: "asset" }, h("p", {}, path), h("p", { class: "message" }, "escape goes back")));
  }
  function route() {
    const asset = location.pathname.match(/^\/a\/([^/]+)$/);
    if (asset !== null)
      showAsset(decodeURIComponent(asset[1]));
    else
      showSearch();
  }
  function back() {
    if (history.state !== null)
      history.back();
    else
      go({ q: "" });
  }
  function typing(target) {
    return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
  }
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target))
      return;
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
    if (grid.key(e.key))
      e.preventDefault();
  });
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", route);
  document.body.replaceChildren(h("header", {}, words, chips, packFilter, count), screen);
  route();
  if (location.pathname === "/")
    words.focus();
  packs().then((p) => {
    listed = p;
    if (!location.pathname.startsWith("/a/"))
      renderBar(queryOfURL(location.search));
  }).catch(say);
}
boot();
