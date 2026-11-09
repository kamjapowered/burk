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
async function asset(id) {
  const res = await fetch(`/api/assets/${encodeURIComponent(id)}`);
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
async function putTags(edit) {
  const res = await fetch("/api/tags", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(edit)
  });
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

// view/ui/src/detail.ts
function imageScale(width, height, boxWidth, boxHeight) {
  if (width <= 0 || height <= 0)
    return 1;
  const fit = Math.min(boxWidth / width, boxHeight / height);
  return fit >= 1 ? Math.floor(fit) : fit;
}
function factsOf(a) {
  const out = [
    ["id", a.id],
    ["kind", a.kind],
    ["pack", a.pack],
    ["path", a.path],
    ["size", String(a.size)]
  ];
  if (a.crc32 !== undefined)
    out.push(["crc32", a.crc32]);
  if (a.width !== undefined && a.height !== undefined)
    out.push(["dimensions", `${a.width}x${a.height}`]);
  if (a.duration_ms !== undefined)
    out.push(["duration", `${a.duration_ms / 1000}s`]);
  return out;
}
function tagWords(input) {
  return input.split(/[\s,]+/).filter((w) => w !== "");
}
var SAMPLE = "the quick brown fox jumps over the lazy dog";
var GLYPHS = ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789"];
var FONT_SIZES = [16, 32, 64];
function previewOf(a) {
  const raw = `/raw/${encodeURIComponent(a.id)}`;
  switch (a.kind) {
    case "image": {
      const img = h("img", { src: raw, alt: a.path });
      const preview = h("div", { class: "preview image" }, img);
      img.addEventListener("load", () => fitImage(img, preview), { once: true });
      return preview;
    }
    case "audio":
      return h("div", { class: "preview audio" }, h("audio", { src: raw, controls: "", preload: "metadata" }));
    case "font":
      return fontPreview(a, raw);
  }
  return h("div", { class: "preview none" }, "no preview");
}
function fitImage(img, preview) {
  const fit = () => {
    const k = imageScale(img.naturalWidth, img.naturalHeight, preview.clientWidth, preview.clientHeight);
    img.style.width = `${img.naturalWidth * k}px`;
    img.style.height = `${img.naturalHeight * k}px`;
  };
  fit();
  new ResizeObserver(fit).observe(preview);
}
function fontPreview(a, raw) {
  const lines = h("div", { class: "font-lines" });
  const status = h("p", { class: "message" }, "loading the font");
  const samples = [];
  const input = h("input", {
    type: "text",
    class: "sample-input",
    value: SAMPLE,
    "aria-label": "sample text",
    oninput: () => {
      for (const s of samples)
        s.textContent = input.value;
    }
  });
  const family = `burk-${a.id}`;
  const face = new FontFace(family, `url(${raw})`);
  document.fonts.add(face);
  face.load().then(() => {
    status.replaceChildren();
    for (const size of FONT_SIZES) {
      const sample = sampleLine(input.value, family, size);
      samples.push(sample);
      lines.append(sample, ...GLYPHS.map((g) => sampleLine(g, family, size)));
    }
  }).catch((e) => {
    status.replaceChildren(`the font did not load: ${e instanceof Error ? e.message : String(e)}`);
  });
  return h("div", { class: "preview font" }, input, status, lines);
}
function sampleLine(text, family, size) {
  const line = h("div", { class: "font-sample" }, text);
  line.style.fontFamily = `"${family}"`;
  line.style.fontSize = `${size}px`;
  return line;
}
function renderAssetPage(a, opts) {
  const facts = h("dl", { class: "facts" });
  for (const [name, value] of factsOf(a))
    facts.append(h("dt", {}, name), h("dd", {}, value));
  const add = h("button", { type: "button", class: "add-export", onclick: () => opts.addToExport(a.id) }, "add to export");
  const pack = h("a", { class: "pack-link", href: `/p/${encodeURIComponent(a.pack)}` }, "the pack and its licence");
  const message = h("p", { class: "message" });
  return h("section", { class: "asset", "data-id": a.id }, previewOf(a), h("aside", {}, facts, add, pack, renderTags(a, message), message));
}
function renderTags(a, message) {
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", class: "tag-input", placeholder: "add tags: ui, cozy", "aria-label": "add tags" });
  const edit = (words, remove) => {
    putTags(remove ? { id: a.id, words, remove } : { id: a.id, words }).then((after) => {
      message.replaceChildren();
      if (!remove)
        input.value = "";
      draw(after);
    }).catch((e) => message.replaceChildren(e instanceof Error ? e.message : String(e)));
  };
  const draw = (now) => {
    list.replaceChildren(...(now.tags ?? []).map((t) => {
      const pack = now.pack_tags?.find((p) => p.tag === t);
      if (pack !== undefined)
        return h("span", { class: "tag pack-tag", "data-tag": t, title: `a tag of the pack ${pack.pack}` }, t);
      return h("span", { class: "tag", "data-tag": t }, t, h("button", { type: "button", "aria-label": `remove ${t}`, onclick: () => edit([t], true) }, "×"));
    }));
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter")
      return;
    const words = tagWords(input.value);
    if (words.length > 0)
      edit(words, false);
  });
  draw(a);
  return h("div", { class: "tags" }, list, input);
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
var PAGE = 200;
var MAX_PAGE = 2000;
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
function pageSize(rows, columns, loaded, ahead, page, max) {
  const need = (rows.end + ahead) * columns - loaded;
  return Math.min(max, Math.max(page, Math.ceil(need / page) * page));
}
function loadingText(loaded, total) {
  return `loading ${loaded.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;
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
  const page = opts.page ?? PAGE;
  const maxPage = opts.maxPage ?? MAX_PAGE;
  const loading = h("div", { class: "grid-loading" });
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
    rows.style.height = `${totalHeight(Math.max(total, hits.length), cols, tiles)}px`;
    const range = visibleRows(view.scrollTop, view.height, rowCount(Math.max(total, hits.length), cols), tiles, overscan);
    const first = Math.min(range.first * cols, hits.length);
    const end = Math.min(range.end * cols, hits.length);
    showLoading(cursor !== undefined && range.end * cols > hits.length && hits.length < total);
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
  function showLoading(on) {
    if (!on) {
      loading.remove();
      return;
    }
    loading.textContent = loadingText(hits.length, total);
    loading.style.top = `${view.scrollTop}px`;
    if (loading.parentNode === null)
      rows.appendChild(loading);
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
  async function fetchNext(after, limit) {
    const mine = search;
    try {
      let restart = false;
      const got = await fetchPage(after, limit).catch((e) => {
        if (!(e instanceof StaleCursor) || mine !== search)
          throw e;
        restart = true;
        return fetchPage("", limit);
      });
      if (mine !== search)
        return;
      if (restart)
        clear();
      hits = restart ? got.hits.slice() : hits.concat(got.hits);
      if (selected >= hits.length)
        selected = -1;
      total = got.total;
      opts.counted?.(total);
      cursor = got.hits.length > 0 ? got.next : undefined;
    } finally {
      if (mine === search) {
        fetching = null;
        loading.remove();
      }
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
    fetching = fetchNext(cursor, pageSize(range, columns(), hits.length, ahead, page, maxPage));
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
      loading.remove();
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

// view/ui/src/tray.ts
var SELECTION_KEY = "burk.selection";
function selectedIDs(store) {
  const raw = store.getItem(SELECTION_KEY);
  if (raw === null)
    return [];
  let held;
  try {
    held = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(held) || !held.every((id) => typeof id === "string"))
    return [];
  return held;
}
function addToSelection(store, id) {
  const ids = selectedIDs(store);
  if (!ids.includes(id))
    ids.push(id);
  store.setItem(SELECTION_KEY, JSON.stringify(ids));
  return ids;
}
function selectionText(n) {
  return n === 1 ? "1 to export" : `${n} to export`;
}

// view/ui/src/main.ts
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
  const selection = h("p", { class: "selection-count" });
  let listed = [];
  let shown = 0;
  let gridSearch = "";
  let gridScroll = 0;
  function go(q) {
    history.pushState(null, "", urlOfQuery(q));
    route(true);
  }
  function openAsset(a) {
    gridScroll = grid.element.scrollTop;
    history.pushState({ path: a.path }, "", `/a/${encodeURIComponent(a.id)}`);
    route(false);
  }
  function countSelection(ids) {
    selection.replaceChildren(ids.length === 0 ? "" : selectionText(ids.length));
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
      gridSearch = "";
      count.replaceChildren();
      return;
    }
    try {
      const first = await search({ ...q, limit: PAGE });
      if (mine !== shown)
        return;
      grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
      gridSearch = location.search;
      grid.element.scrollTop = 0;
      count.replaceChildren(countText(first.total));
      await grid.update(viewOf());
    } catch (e) {
      if (mine === shown)
        say(e);
    }
  }
  function showSearch(fresh) {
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
    runSearch(q);
  }
  async function showAsset(id) {
    const mine = ++shown;
    message.replaceChildren();
    screen.replaceChildren(message);
    try {
      const a = await asset(id);
      if (mine !== shown)
        return;
      screen.replaceChildren(renderAssetPage(a, { addToExport: (id) => countSelection(addToSelection(sessionStorage, id)) }));
    } catch (e) {
      if (mine === shown)
        say(e);
    }
  }
  function route(fresh) {
    const asset = location.pathname.match(/^\/a\/([^/]+)$/);
    if (asset !== null)
      showAsset(decodeURIComponent(asset[1]));
    else
      showSearch(fresh);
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
  window.addEventListener("popstate", () => route(false));
  document.body.replaceChildren(h("header", {}, words, chips, packFilter, count, selection), screen);
  countSelection(selectedIDs(sessionStorage));
  route(true);
  if (location.pathname === "/")
    words.focus();
  packs().then((p) => {
    listed = p;
    if (!location.pathname.startsWith("/a/"))
      renderBar(queryOfURL(location.search));
  }).catch(say);
}
boot();
