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
  if (query.tag !== undefined)
    params.set("tag", query.tag);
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
async function putThumb(id, up) {
  const res = await fetch(`/api/thumbs/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(up)
  });
  if (!res.ok)
    throw new Error(await errorOf(res));
}
async function packInfo(key) {
  const res = await fetch(packAPI(key));
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
async function putLicence(key, l) {
  return putPack(`${packAPI(key)}/licence`, l);
}
async function putPackTags(key, edit) {
  return putPack(`${packAPI(key)}/tags`, edit);
}
async function games() {
  const res = await fetch("/api/games");
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
async function exportPlan(req) {
  const res = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req)
  });
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
function packAPI(key) {
  return `/api/packs/${encodeURIComponent(key)}`;
}
async function putPack(url, body) {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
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
async function shortlistRequest(path, method = "GET", body) {
  const res = await fetch(path, method === "GET" ? {} : {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {})
  });
  if (!res.ok)
    throw new Error(await errorOf(res));
  return await res.json();
}
var shortlistPath = (name) => `/api/shortlists/${encodeURIComponent(name)}`;
var fetchShortlists = (all = false) => shortlistRequest(`/api/shortlists${all ? "?all=1" : ""}`);
var loadShortlist = async (name) => (await shortlistRequest(shortlistPath(name))).shortlist;
var updateShortlist = async (name, suffix, method, body) => (await shortlistRequest(shortlistPath(name) + suffix, method, body)).shortlist;

// view/ui/src/asset_step.ts
var STEP_KEYS = [
  ["←", "previous"],
  ["→", "next"]
];
function stepBy(key) {
  return key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
}
function gridOfState(state) {
  if (typeof state !== "object" || state === null || !("grid" in state))
    return "";
  return typeof state.grid === "string" ? state.grid : "";
}
function assetOfPath(pathname) {
  const m = pathname.match(/^\/a\/([^/]+)$/);
  if (m === null)
    return "";
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return "";
  }
}
function createStepper(opts) {
  let stepping = 0;
  function steps(id) {
    const page = opts.gridPage();
    return page !== "" && gridOfState(history.state) === page && opts.grid.indexOf(id) >= 0;
  }
  async function step(id, by) {
    const mine = ++stepping;
    const index = opts.grid.indexOf(id) + by;
    if (index < 0)
      return;
    const next = await opts.grid.hitAt(index);
    const here = assetOfPath(location.pathname);
    if (next === null || mine !== stepping || here !== id || opts.grid.indexOf(id) + by !== index || !steps(id))
      return;
    opts.grid.select(index);
    history.replaceState(history.state, "", `/a/${encodeURIComponent(next.id)}`);
    opts.show();
  }
  return {
    steps,
    key(key) {
      const by = stepBy(key);
      const id = assetOfPath(location.pathname);
      if (by === 0 || id === "" || !steps(id))
        return false;
      step(id, by).catch(opts.failed);
      return true;
    }
  };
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
function focusedKey(e) {
  const t = e.target;
  if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement)
    return true;
  const link = t instanceof HTMLAnchorElement && !t.classList.contains("tile");
  return (e.key === " " || e.key === "Enter") && (t instanceof HTMLButtonElement || link);
}

// view/ui/src/components.ts
function icon(name) {
  return h("span", { class: `icon icon-${name}`, "aria-hidden": "true" });
}
function sprite(name) {
  return h("span", { class: `sprite sprite-${name}`, "aria-hidden": "true" });
}
function keycap(key) {
  return h("span", { class: "keycap frame pressable" }, key);
}
var KEY_OF = { arrows: "ArrowRight", "←": "ArrowLeft", "→": "ArrowRight", enter: "Enter", space: " ", esc: "Escape" };
function pressKey(key) {
  if (document.activeElement instanceof HTMLElement)
    document.activeElement.blur();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: KEY_OF[key] ?? key, bubbles: true, cancelable: true }));
}
function actionButton(cls, text, key, run) {
  return h("button", { type: "button", class: `${cls} button frame pressable`, onclick: () => run() }, text, keycap(key));
}
function keyHint(key, does) {
  return h("div", { class: "key" }, keycap(key), h("span", { class: "key-does" }, does));
}
function keyRow(key, does) {
  const cap = h("button", {
    type: "button",
    class: "keycap frame pressable",
    tabindex: "-1",
    onmousedown: (e) => e.preventDefault(),
    onclick: () => pressKey(key)
  }, key);
  return h("div", { class: "key" }, cap, h("span", { class: "key-does" }, does));
}
function setKeyDoes(legend, key, does) {
  for (const row of legend.querySelectorAll(".key")) {
    if (row.querySelector(".keycap")?.textContent === key)
      row.querySelector(".key-does")?.replaceChildren(does);
  }
}
function panel(cls, heading, aside, ...children) {
  const head = h("div", { class: "heading" }, h("h2", {}, heading));
  if (aside !== null)
    head.append(aside);
  return h("section", { class: `${cls} frame` }, head, ...children);
}

// view/ui/src/bar.ts
function queryOfURL(search) {
  const params = new URLSearchParams(search);
  const q = { q: params.get("q") ?? "" };
  const kind = params.get("kind") ?? "";
  const pack = params.get("pack") ?? "";
  const tag = params.get("tag") ?? "";
  if (kind !== "")
    q.kind = kind;
  if (pack !== "")
    q.pack = pack;
  if (tag !== "")
    q.tag = tag;
  return q;
}
function urlOfQuery(q) {
  const params = new URLSearchParams({ q: q.q });
  if (q.kind !== undefined && q.kind !== "")
    params.set("kind", q.kind);
  if (q.pack !== undefined && q.pack !== "")
    params.set("pack", q.pack);
  if (q.tag !== undefined && q.tag !== "")
    params.set("tag", q.tag);
  return `/?${params}`;
}
function renderPackFilter(packs, selected, pick) {
  const option = (value, text) => h("option", value === (selected ?? "") ? { value, selected: "" } : { value }, text);
  const select = h("select", {
    class: "pack-filter",
    "aria-label": "pack",
    onchange: () => pick(select.value === "" ? undefined : select.value)
  }, option("", "all packs"), ...packs.map((p) => option(p.key, p.error === undefined ? p.name : `${p.name} (unreadable)`)));
  return select;
}
function numberText(n) {
  return n.toLocaleString("en-US");
}
function foundText(total) {
  return `${numberText(total)} found`;
}
function headingText(q, total) {
  if (!everyAsset(q))
    return foundText(total);
  return `${numberText(total)} ${total === 1 ? "asset" : "assets"}`;
}
function everyAsset(q) {
  return q.q.trim() === "" && (q.tag ?? "") === "";
}
function nothingText(q) {
  return `nothing matches “${q}”`;
}
var RESULTS_ID = "results";
function renderTabs(counts, selected, pick) {
  const all = KINDS.reduce((n, k) => n + (counts[k] ?? 0), 0);
  const tab = (kind, count, picks) => {
    const on = picks === selected;
    return h("button", {
      type: "button",
      role: "tab",
      class: on ? "tab frame tab-on" : "tab frame",
      "data-kind": kind,
      "aria-selected": on ? "true" : "false",
      "aria-controls": RESULTS_ID,
      onclick: () => pick(picks)
    }, icon(kind), h("span", { class: "tab-label" }, kind), h("span", { class: "tab-count" }, numberText(count)));
  };
  return h("div", { class: "tabs", role: "tablist", "aria-label": "kind" }, tab("all", all, undefined), ...KINDS.map((k) => tab(k, counts[k] ?? 0, k)));
}
function renderTagMark(tag, clear) {
  if (tag === undefined || tag === "")
    return h("span", { class: "tag-filter" });
  return h("span", { class: "tag-filter" }, h("button", {
    type: "button",
    class: "mark frame tag-mark",
    "data-tag": tag,
    title: `only assets tagged ${tag}: click to search them all`,
    "aria-label": `remove the tag ${tag}`,
    onclick: () => clear()
  }, tag, icon("remove")));
}

// view/ui/src/tray_plan.ts
function exportRequestOf(game, ids, folders, dryRun) {
  const items = ids.map((id) => folders[id] === undefined ? { id } : { id, to: folders[id] });
  return { game, items, dry_run: dryRun };
}
function ownerText(s) {
  if (s.outcome !== "conflict")
    return "";
  return s.owner === undefined || s.owner === "" ? "not exported by burk" : `owned by ${s.owner}`;
}
function planCounts(plan) {
  const n = { new: 0, there: 0, conflict: 0 };
  for (const s of plan.steps) {
    if (s.outcome === "new")
      n.new++;
    else if (s.outcome === "already there")
      n.there++;
    else
      n.conflict++;
  }
  return n;
}
function filesText(n) {
  return `${numberText(n)} ${n === 1 ? "file" : "files"}`;
}
var CONFLICT_LINE = "a conflict stops the export: give that file another folder, or remove it.";
var CHOOSE_LINE = "choose a game";
function doneText(n, game) {
  return `exported ${filesText(n)} into ${game}, listed in assets/burk.json.`;
}
function canExport(plan) {
  return plan.steps.length > 0 && plan.steps.every((s) => s.outcome !== "conflict");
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
function toggleSelection(store, id) {
  return selectedIDs(store).includes(id) ? removeFromSelection(store, id) : addToSelection(store, id);
}
function togglePicked(store, ids) {
  const held = selectedIDs(store);
  const holds = new Set(held);
  const picked = [...new Set(ids)];
  if (!picked.every((id) => holds.has(id))) {
    const after = held.concat(picked.filter((id) => !holds.has(id)));
    store.setItem(SELECTION_KEY, JSON.stringify(after));
    return after;
  }
  const out = new Set(picked);
  const after = held.filter((id) => !out.has(id));
  store.setItem(SELECTION_KEY, JSON.stringify(after));
  const folders = foldersOf(store);
  if (picked.some((id) => id in folders)) {
    for (const id of picked)
      delete folders[id];
    store.setItem(FOLDERS_KEY, JSON.stringify(folders));
  }
  return after;
}
function bagVerb(inBag) {
  return inBag ? "take out" : "put in bag";
}
var FOLDERS_KEY = "burk.folders";
var GAME_KEY = "burk.game";
function removeFromSelection(store, id) {
  const ids = selectedIDs(store).filter((held) => held !== id);
  store.setItem(SELECTION_KEY, JSON.stringify(ids));
  const folders = foldersOf(store);
  if (id in folders) {
    delete folders[id];
    store.setItem(FOLDERS_KEY, JSON.stringify(folders));
  }
  return ids;
}
function emptySelection(store) {
  store.setItem(SELECTION_KEY, "[]");
  store.setItem(FOLDERS_KEY, "{}");
}
function foldersOf(store) {
  const raw = store.getItem(FOLDERS_KEY);
  if (raw === null)
    return {};
  let held;
  try {
    held = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof held !== "object" || held === null || Array.isArray(held))
    return {};
  const folders = {};
  for (const [id, folder] of Object.entries(held)) {
    if (typeof folder !== "string")
      return {};
    folders[id] = folder;
  }
  return folders;
}
function setFolder(store, id, folder) {
  const folders = foldersOf(store);
  const trimmed = folder.trim();
  if (trimmed === "")
    delete folders[id];
  else
    folders[id] = trimmed;
  store.setItem(FOLDERS_KEY, JSON.stringify(folders));
  return folders;
}
function chosenGame(store, games) {
  const game = store.getItem(GAME_KEY) ?? "";
  return games.includes(game) ? game : "";
}
function chooseGame(store, game) {
  store.setItem(GAME_KEY, game);
}

// view/ui/src/picked.ts
function pickedText(n) {
  return `${numberText(n)} picked`;
}
function pickedVerb(assets, inBag) {
  return bagVerb(assets.length > 0 && assets.every((a) => inBag(a.id)));
}
function kindsText(assets) {
  const counts = new Map;
  for (const a of assets)
    counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1);
  const order = [...KINDS, ...[...counts.keys()].filter((k) => !KINDS.includes(k))];
  return order.flatMap((k) => counts.has(k) ? [`${numberText(counts.get(k) ?? 0)} ${k}`] : []).join(", ");
}
function packsText(assets) {
  const keys = new Set(assets.map((a) => a.pack));
  if (keys.size !== 1)
    return `${numberText(keys.size)} packs`;
  return assets[0].pack_name ?? assets[0].pack;
}
function renderPicked(assets, verb, put) {
  const facts = h("dl", { class: "facts" });
  const rows = [
    ["kinds", kindsText(assets)],
    ["packs", packsText(assets)]
  ];
  for (const [term, value] of rows)
    facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  return panel("picked", pickedText(assets.length), null, facts, h("div", { class: "actions" }, actionButton("put-in-bag", verb, "x", put)));
}

// view/ui/src/bag.ts
function createBag(opts, store) {
  let held = new Set;
  const bag = {
    has: (id) => held.has(id),
    show(ids) {
      held = new Set(ids);
      opts.counted(ids.length);
      opts.side.showBag(ids);
      opts.grid.markBag();
      bag.showVerb();
      const page = opts.assetPage();
      page?.showBag(held.has(page.element.getAttribute("data-id") ?? ""));
    },
    toggle: (id) => bag.show(toggleSelection(store, id)),
    togglePicked: (ids) => bag.show(togglePicked(store, ids)),
    takeOut: (id) => bag.show(removeFromSelection(store, id)),
    showVerb(a = opts.grid.selectedAsset) {
      const page = opts.packPage();
      if (page === null)
        return;
      const many = opts.grid.picked;
      if (many.length < 2) {
        page.showPicked(null);
        page.showVerb(bagVerb(a !== null && held.has(a.id)));
        return;
      }
      const verb = pickedVerb(many, bag.has);
      page.showPicked(renderPicked(many, verb, () => bag.togglePicked(many.map((p) => p.id))));
      page.showVerb(verb);
    }
  };
  return bag;
}

// view/ui/src/asset_copy.ts
var COPIED_MS = 1500;
var GAME_HOLE = "<game>";
var FOLDER_HOLE = "<folder>";
var NO_CLIPBOARD = "could not copy: the clipboard is not available here";
function shellWord(word) {
  if (/^[A-Za-z0-9._/-]+$/.test(word))
    return word;
  return `'${word.replaceAll("'", `'\\''`)}'`;
}
function exportLine(a, game, folder = "") {
  const line = `burk export ${game === "" ? GAME_HOLE : shellWord(game)} ${a.id}`;
  if (folder !== "")
    return `${line} --to ${shellWord(folder)}`;
  return a.kind === "other" ? `${line} --to ${FOLDER_HOLE}` : line;
}
function createCopies(buttons, failed) {
  let left = false;
  const timers = new Set;
  const make = ([cls, text, value]) => {
    let timer;
    const button = h("button", { type: "button", class: `${cls} button frame pressable`, onclick: () => {
      const clipboard = navigator.clipboard;
      if (clipboard === undefined) {
        failed(NO_CLIPBOARD);
        return;
      }
      Promise.resolve().then(() => clipboard.writeText(value())).then(() => {
        if (left)
          return;
        if (timer !== undefined)
          timers.delete(timer);
        clearTimeout(timer);
        button.replaceChildren("copied");
        timer = setTimeout(() => button.replaceChildren(text), COPIED_MS);
        timers.add(timer);
      }, (e) => {
        if (!left)
          failed(`could not copy: ${e instanceof Error ? e.message : String(e)}`);
      });
    } }, text);
    return button;
  };
  const element = h("div", { class: "actions copies" }, ...buttons.map(make));
  return {
    element,
    leave() {
      left = true;
      for (const t of timers)
        clearTimeout(t);
      timers.clear();
    }
  };
}

// view/ui/src/header.ts
function field(label, ...children) {
  return h("label", { class: "field frame" }, h("span", { class: "field-label" }, label), ...children);
}
function counter(name, item, label, n) {
  return h("span", { class: "counter", "data-counter": name }, sprite(item), h("span", { class: "counter-text" }, n, h("span", { class: "counter-label" }, label)));
}
function createBar(opts) {
  const words = h("input", {
    type: "search",
    "aria-label": "find",
    oninput: () => opts.typed(words.value),
    onkeydown: (e) => {
      if (e instanceof KeyboardEvent && e.key === "Enter")
        opts.find(words.value);
    }
  });
  const packSlot = h("span", { class: "field-control" });
  const assets = h("span", { class: "counter-n" }, "0");
  const jars = h("span", { class: "counter-n" }, "0");
  const shortlists = h("span", { class: "counter-n" }, "0");
  const bag = h("span", { class: "counter-n" }, "0");
  const element = h("header", { class: "bar" }, h("a", { class: "logo", href: "/", onclick: link(opts, "/") }, sprite("jar"), h("span", { class: "logo-name" }, "burk")), field("find", words, keycap("/")), field("pack", packSlot, h("span", { class: "field-arrow", "aria-hidden": "true" }, "▾")), counter("assets", "coin", "assets", assets), counter("packs", "jar", "packs", jars), h("a", { class: "counter-link", href: "/shortlists", onclick: link(opts, "/shortlists") }, counter("shortlists", "jar", "shortlists", shortlists)), h("a", { class: "counter-link", href: "/export", onclick: link(opts, "/export") }, counter("bag", "bag", "in bag", bag)));
  return {
    element,
    words,
    showPacks(packs) {
      assets.replaceChildren(numberText(packs.reduce((n, p) => n + p.assets, 0)));
      jars.replaceChildren(numberText(packs.length));
    },
    showPackFilter(filter) {
      packSlot.replaceChildren(filter);
    },
    countShortlists(n) {
      shortlists.replaceChildren(numberText(n));
    },
    countBag(n) {
      bag.replaceChildren(numberText(n));
    }
  };
}
function link(opts, path) {
  return (e) => {
    e.preventDefault();
    opts.follow(path);
  };
}

// view/ui/src/model_viewer.ts
var BUNDLE = "/static/viewer3d.js";
function modelFormat(path) {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return ext === "glb" || ext === "fbx" ? ext : null;
}
function controlsOf(scene) {
  const label = h("span", { class: "play-label" }, "play");
  const played = h("div", { class: "played" });
  const time = h("p", { class: "time" });
  const draw = () => {
    const text = scene.playing ? "pause" : "play";
    if (label.textContent !== text)
      label.textContent = text;
    played.style.width = `${scene.seconds > 0 ? scene.time / scene.seconds * 100 : 0}%`;
    time.textContent = `${durationText(scene.time * 1000)} of ${durationText(scene.seconds * 1000)}`;
  };
  const toggle = () => {
    scene.toggle();
    draw();
  };
  const progress = h("div", {
    class: "progress frame",
    onclick: (e) => {
      const at = e.clientX - progress.getBoundingClientRect().left - progress.clientLeft;
      if (progress.clientWidth > 0)
        scene.seek(at / progress.clientWidth);
      draw();
    }
  }, played);
  const play = h("button", { type: "button", class: "play button frame pressable", onclick: toggle }, label, keycap("space"));
  const element = h("div", { class: "clip-controls" }, play, progress, time);
  if (scene.clips.length > 1) {
    const select = h("select", { class: "clip-select", "aria-label": "clip" }, ...scene.clips.map((c, i) => h("option", { value: String(i) }, c.name)));
    select.addEventListener("change", () => {
      scene.select(select.selectedIndex);
      draw();
      select.blur();
    });
    element.append(select);
  }
  draw();
  return { element, toggle, draw };
}
function modelViewer(a, format, raw, hooks) {
  const stage = h("div", { class: "stage" });
  const element = h("div", { class: "viewer frame model" }, stage);
  const left = new AbortController;
  let scene = null;
  const viewer = {
    element,
    toggle: null,
    leave: () => {
      left.abort();
      scene?.dispose();
      scene = null;
    }
  };
  const report = (what, e) => {
    if (!left.signal.aborted)
      hooks.failed?.(`the model ${a.path} did not ${what}: ${e instanceof Error ? e.message : String(e)}`);
  };
  const broke = (e) => {
    scene = null;
    viewer.toggle = null;
    element.querySelector(".clip-controls")?.remove();
    report("render", e);
  };
  const uncached = async () => {
    const res = await fetch(`/thumb/${encodeURIComponent(a.id)}`, { method: "HEAD", signal: left.signal });
    return res.status === 404;
  };
  const keep = (png) => void hooks.thumbs?.keep(a.id, png).catch(() => {
    return;
  });
  const open = async () => {
    const missing = hooks.thumbs !== undefined && await uncached().catch(() => false);
    const bundle = await import(BUNDLE);
    const res = await fetch(raw, { signal: left.signal });
    if (!res.ok)
      throw new Error(`${res.status} ${res.statusText}`);
    let draw = () => {
      return;
    };
    const opened = await bundle.openScene(stage, await res.arrayBuffer(), format, left.signal, () => draw(), broke, missing ? keep : undefined);
    if (left.signal.aborted)
      return opened.dispose();
    scene = opened;
    if (opened.clips.length === 0)
      return;
    const controls = controlsOf(opened);
    element.append(controls.element);
    draw = controls.draw;
    viewer.toggle = controls.toggle;
    hooks.playable?.();
  };
  open().catch((e) => report("load", e));
  return viewer;
}

// view/ui/src/scale.ts
function imageScale(width, height, boxWidth, boxHeight) {
  if (width <= 0 || height <= 0)
    return 1;
  const fit = Math.min(boxWidth / width, boxHeight / height);
  return fit >= 1 ? Math.floor(fit) : fit;
}
function scaleText(k) {
  return `×${Number(k.toFixed(2))}`;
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
function extensionText(name, kind) {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? kind : name.slice(dot).toLowerCase();
}
var SPRITE_BOX = 100;
function thumbOf(a, name, box) {
  const img = h("img", {
    src: `/thumb/${a.id}`,
    alt: "",
    draggable: "false",
    onerror: () => img.replaceWith(document.createTextNode(extensionText(name, a.kind)))
  });
  if (a.width !== undefined && a.height !== undefined && a.width > 0 && a.height > 0) {
    const scale = imageScale(a.width, a.height, box, box);
    img.style.width = `${Math.round(a.width * scale)}px`;
    img.style.height = `${Math.round(a.height * scale)}px`;
  }
  return img;
}
function modelThumbOf(a, name, format, thumbs) {
  const extension = () => document.createTextNode(extensionText(name, a.kind));
  const image = (onerror) => {
    const el = h("img", { src: `/thumb/${a.id}`, alt: "", draggable: "false", onerror });
    el.style.imageRendering = "auto";
    return el;
  };
  const img = image(() => {
    const text = extension();
    img.replaceWith(text);
    thumbs?.make(a, format, text).then((made) => {
      if (!made)
        return;
      const drawn = image(() => drawn.replaceWith(extension()));
      text.replaceWith(drawn);
    });
  });
  return img;
}
function faceOf(a, name, thumbs) {
  switch (a.kind) {
    case "image":
      return [thumbOf(a, name, SPRITE_BOX)];
    case "audio":
      return [icon("audio"), h("span", { class: "face-text" }, a.duration_ms === undefined ? extensionText(name, a.kind) : durationText(a.duration_ms))];
    case "font":
      return [h("span", { class: "face-font" }, "Aa")];
  }
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  if (format !== null)
    return [modelThumbOf(a, name, format, thumbs)];
  return [icon("other"), h("span", { class: "face-text" }, extensionText(name, a.kind))];
}
function markTile(el, selected, inBag) {
  el.setAttribute("class", `tile${selected ? " selected" : ""}${inBag ? " in-bag" : ""}`);
  el.setAttribute("aria-selected", selected ? "true" : "false");
  const f = el.childNodes[0];
  if (f === undefined)
    return;
  f.setAttribute("class", `face frame${selected ? " selected" : ""}`);
  const mark = [...f.childNodes].find((n) => n.nodeType === 1 && (n.getAttribute("class") ?? "").includes("bag-mark"));
  if (inBag && mark === undefined)
    f.appendChild(bagMark());
  if (!inBag && mark !== undefined)
    mark.parentNode?.removeChild(mark);
}
function bagMark() {
  return h("span", { class: "sprite sprite-bag bag-mark", title: "in the bag" });
}
function renderTile(a, index, inBag = false, thumbs) {
  const name = baseName(a.path);
  const el = h("a", { class: "tile", href: `/a/${encodeURIComponent(a.id)}`, tabindex: "-1", "data-id": a.id, "data-index": String(index), "data-kind": a.kind, title: a.path }, h("div", { class: "face frame" }, ...faceOf(a, name, thumbs)), h("div", { class: "name" }, name));
  if (inBag)
    markTile(el, false, true);
  return el;
}

// view/ui/src/viewer.ts
var stay = () => {
  return;
};
var SAMPLE = "the quick brown fox jumps over the lazy dog";
var FONT_LINES = [
  [null, 56],
  ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", 33.6],
  ["abcdefghijklmnopqrstuvwxyz 0123456789", 22.4]
];
function viewerOf(a, hooks) {
  const raw = `/raw/${encodeURIComponent(a.id)}`;
  switch (a.kind) {
    case "image":
      return imageViewer(a, raw, hooks);
    case "audio":
      return audioViewer(a, raw, hooks);
    case "font":
      return fontViewer(a, raw, hooks);
  }
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  return format === null ? noViewer(a) : modelViewer(a, format, raw, hooks);
}
function noViewer(a) {
  const ext = extensionText(baseName(a.path), a.kind);
  return {
    element: h("div", { class: "viewer frame none" }, icon("other"), h("p", { class: "no-preview" }, "no preview"), h("p", { class: "ext" }, a.kind === "archive" ? `${ext} · not indexed` : ext)),
    toggle: null,
    leave: stay
  };
}
function imageViewer(a, raw, hooks) {
  const img = h("img", { src: raw, alt: a.path });
  const viewer = h("div", { class: "viewer frame image" }, img);
  const fit = () => {
    const k = imageScale(img.naturalWidth, img.naturalHeight, viewer.clientWidth, viewer.clientHeight);
    img.style.width = `${img.naturalWidth * k}px`;
    img.style.height = `${img.naturalHeight * k}px`;
    hooks.scaled?.(scaleText(k));
  };
  let observer = null;
  img.addEventListener("load", () => {
    fit();
    observer = new ResizeObserver(fit);
    observer.observe(viewer);
  }, { once: true });
  return { element: viewer, toggle: null, leave: () => observer?.disconnect() };
}
function audioViewer(a, raw, hooks) {
  const audio = h("audio", { src: raw, preload: "metadata" });
  const label = h("span", { class: "play-label" }, "play");
  const played = h("div", { class: "played" });
  const length = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (a.duration_ms ?? 0) / 1000;
  const toggle = () => {
    if (audio.paused)
      audio.play().catch((e) => {
        if (!(e instanceof DOMException && e.name === "AbortError"))
          hooks.failed?.(`the sound did not play: ${e instanceof Error ? e.message : String(e)}`);
      });
    else
      audio.pause();
    draw();
  };
  const progress = h("div", {
    class: "progress frame",
    onclick: (e) => {
      const at = e.clientX - progress.getBoundingClientRect().left - progress.clientLeft;
      if (progress.clientWidth > 0)
        audio.currentTime = Math.min(1, Math.max(0, at / progress.clientWidth)) * length();
    }
  }, played);
  const time = h("p", { class: "time" }, `${durationText(0)} of ${durationText(a.duration_ms ?? 0)}`);
  const draw = () => {
    const total = length();
    label.textContent = audio.paused ? "play" : "pause";
    played.style.width = `${total > 0 ? audio.currentTime / total * 100 : 0}%`;
    time.textContent = `${durationText(audio.currentTime * 1000)} of ${durationText(total * 1000)}`;
  };
  for (const type of ["loadedmetadata", "play", "pause", "timeupdate", "seeked", "ended"])
    audio.addEventListener(type, draw);
  const play = h("button", { type: "button", class: "play button frame pressable", onclick: toggle }, label, keycap("space"));
  return { element: h("div", { class: "viewer frame audio" }, play, progress, time, audio), toggle, leave: () => audio.pause() };
}
function fontViewer(a, raw, hooks) {
  const lines = h("div", { class: "font-lines" });
  let sample = null;
  const input = h("input", {
    type: "text",
    class: "sample-input",
    value: SAMPLE,
    oninput: () => {
      if (sample !== null)
        sample.textContent = input.value;
    }
  });
  const family = `burk-${a.id}`;
  const face = new FontFace(family, `url(${raw})`);
  document.fonts.add(face);
  face.load().then(() => {
    lines.replaceChildren(...FONT_LINES.map(([text, size]) => {
      const line = h("div", { class: "font-sample" }, text ?? input.value);
      line.style.fontFamily = `"${family}"`;
      line.style.fontSize = `${size}px`;
      if (text === null)
        sample = line;
      return line;
    }));
  }).catch((e) => hooks.failed?.(`the font did not load: ${e instanceof Error ? e.message : String(e)}`));
  return { element: h("div", { class: "viewer frame font" }, field("sample", input), lines), toggle: null, leave: () => document.fonts.delete(face) };
}

// view/ui/src/detail.ts
function assetFacts(a) {
  const name = baseName(a.path);
  const dot = name.lastIndexOf(".");
  const out = [
    ["path", a.path],
    ["kind", dot <= 0 ? a.kind : `${a.kind} · ${name.slice(dot + 1).toLowerCase()}`],
    ["size", sizeText(a.size)]
  ];
  if (a.width !== undefined && a.height !== undefined)
    out.push(["dimensions", `${a.width} × ${a.height}`]);
  if (a.duration_ms !== undefined)
    out.push(["duration", durationText(a.duration_ms)]);
  out.push(["id", a.id]);
  return out;
}
function sizeText(bytes) {
  if (bytes < 1024)
    return `${bytes} B`;
  let n = bytes / 1024;
  let unit = "KB";
  for (const next of ["MB", "GB"]) {
    if (n < 1024)
      break;
    n /= 1024;
    unit = next;
  }
  return n < 10 ? `${n.toFixed(1)} ${unit}` : `${Math.round(n)} ${unit}`;
}
function tagWords(input) {
  return input.split(/[\s,]+/).filter((w) => w !== "");
}
async function readAsset(id, hint, packOf) {
  const [a, hinted] = await Promise.all([asset(id), hint?.id === id ? packOf(hint.pack) : null]);
  return [a, hinted !== null && hinted.key === a.pack ? hinted : await packOf(a.pack)];
}
function renderAssetPage(a, p, opts) {
  const message = h("p", { class: "message" });
  const heading = h("div", { class: "heading" }, h("h2", {}, baseName(a.path)));
  const viewer = viewerOf(a, {
    thumbs: opts.thumbs,
    scaled: (text) => {
      let scale = heading.querySelector(".scale");
      if (scale === null)
        heading.append(scale = h("span", { class: "scale" }));
      scale.textContent = text;
    },
    failed: (text) => message.replaceChildren(text),
    playable: () => {
      const x = [...legend.querySelectorAll(".key")].find((k) => k.querySelector(".keycap")?.textContent === "x");
      x?.before(keyRow("space", "play"));
    }
  });
  const bagged = a.kind !== "archive";
  const verb = bagVerb(opts.inBag === true);
  const keys = [...viewer.toggle === null ? [] : [["space", "play"]], ["x", verb], ["esc", "back"]];
  const steps = opts.steps === true ? STEP_KEYS : [];
  const legend = panel("keys", "keys", null, ...[...steps, ...bagged ? keys : [["esc", "back"]]].map(([k, d]) => keyRow(k, d)));
  const copies = createCopies(copyButtons(a, opts.store, bagged), (text) => message.replaceChildren(text));
  const pack = renderAssetPack(a, p, opts, bagged, verb, copies.element);
  const side = h("aside", { class: "side" }, pack, ...bagged ? [renderTags(a, message)] : [], legend);
  const element = h("section", { class: "asset", "data-id": a.id }, h("div", { class: "panel frame" }, heading, message, viewer.element), side);
  return {
    element,
    key(key) {
      if (key === "x" && bagged)
        opts.put(a.id);
      else if (key === " " && viewer.toggle !== null)
        viewer.toggle();
      else
        return false;
      return true;
    },
    showBag(inBag) {
      const verb = bagVerb(inBag);
      pack.querySelector("button.put-in-bag")?.replaceChildren(verb, keycap("x"));
      setKeyDoes(legend, "x", verb);
    },
    fail: (text) => message.replaceChildren(text),
    leave() {
      copies.leave();
      viewer.leave();
    }
  };
}
function renderAssetPack(a, p, opts, bagged, verb, copies) {
  const facts = h("dl", { class: "facts" });
  for (const [term, value] of assetFacts(a))
    facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  const href = `/p/${encodeURIComponent(a.pack)}`;
  const open = h("a", { class: "open-pack button frame pressable", href, onclick: (e) => {
    e.preventDefault();
    opts.follow(href);
  } }, "open pack");
  const put = h("button", { type: "button", class: "put-in-bag button frame pressable primary", onclick: () => opts.put(a.id) }, verb, keycap("x"));
  const actions = h("div", { class: "actions" }, ...bagged ? [put] : [], open);
  const section = panel("asset-pack", p?.name ?? a.pack_name ?? a.pack, null, facts, actions, copies);
  section.querySelector(".heading")?.prepend(sprite("jar"));
  return section;
}
function copyButtons(a, store, bagged) {
  const id = ["copy-id", "copy id", () => a.id];
  if (!bagged)
    return [id];
  const line = () => exportLine(a, store?.getItem(GAME_KEY) ?? "", store === undefined ? "" : foldersOf(store)[a.id] ?? "");
  return [id, ["copy-export", "copy export", line]];
}
function renderTags(a, message) {
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", class: "tag-input", "aria-label": "add tags" });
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
        return h("span", { class: "tag mark frame pack-tag", "data-tag": t, title: `a tag of the pack ${pack.pack}` }, t);
      const remove = h("button", { type: "button", class: "tag-remove", "aria-label": `remove ${t}`, onclick: () => edit([t], true) }, icon("remove"));
      return h("span", { class: "tag mark frame", "data-tag": t }, t, remove);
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
  return panel("tags", "tags", null, list, field("add", input, keycap("enter")));
}

// view/ui/src/pack_licence.ts
var CANDIDATES_SHOWN = 3;
function rawLink(p, file, cls, name) {
  const id = p.ids[file] ?? "";
  const attrs = { class: cls, href: `/raw/${encodeURIComponent(id)}`, target: "_blank", rel: "noopener", title: `open ${file}` };
  return name ? h("a", attrs, file, icon("open")) : h("a", { ...attrs, "aria-label": `open ${file}` }, icon("open"));
}
function fact(term, value) {
  return h("div", { class: "fact" }, h("dt", {}, term), value);
}
function renderLicence(p, message) {
  const section = h("section", { class: "licence frame" });
  const draw = (now) => {
    section.replaceChildren(h("div", { class: "heading" }, h("h2", {}, "licence")));
    if (now.licence !== null)
      section.append(renderConfirmed(now, now.licence));
    else
      section.append(...renderForm(now, message, draw));
  };
  draw(p);
  return section;
}
function renderConfirmed(p, l) {
  const file = l.file !== undefined && l.file !== "" ? rawLink(p, l.file, "licence-file", true) : h("span", { class: "licence-none" }, "no licence file");
  const facts = h("dl", { class: "facts" }, fact("file", h("dd", {}, file)));
  if (l.label !== undefined && l.label !== "")
    facts.append(fact("label", h("dd", { class: "licence-label" }, l.label)));
  return facts;
}
function renderForm(p, message, draw) {
  const files = p.candidates ?? [];
  let picked = files[0] ?? "";
  const radio = (file) => {
    const attrs = { type: "radio", name: "licence", value: file, onchange: () => picked = file };
    if (file === picked)
      attrs.checked = "";
    return h("input", attrs);
  };
  const choices = h("div", { class: "choices", role: "radiogroup", "aria-label": "which file is the licence?" });
  const pick = (file, name) => h("label", { class: "choice-label" }, radio(file), h("span", { class: "choice-name" }, name));
  const drawChoices = (shown) => choices.replaceChildren(...shown.map((f) => h("div", { class: "candidate choice", "data-file": f }, pick(f, f), rawLink(p, f, "candidate-file", false))), h("div", { class: "no-licence choice" }, pick("", "no licence file")));
  drawChoices(files.slice(0, CANDIDATES_SHOWN));
  const parts = [h("span", { class: "mark frame licence-unconfirmed" }, "not confirmed"), h("p", { class: "licence-question" }, "which file is the licence?"), choices];
  if (files.length > CANDIDATES_SHOWN) {
    const more = h("button", { type: "button", class: "show-all button frame pressable", onclick: () => {
      more.remove();
      drawChoices(files);
    } }, `show all ${files.length}`);
    parts.push(more);
  }
  const label = h("input", { type: "text", class: "licence-label-input", "aria-label": "licence label" });
  const confirm = () => {
    const named = label.value.trim();
    const l = picked === "" ? { none: true } : { file: picked };
    button.disabled = true;
    putLicence(p.key, named === "" ? l : { ...l, label: named }).then((after) => {
      message.replaceChildren();
      draw(after);
    }).catch((e) => {
      button.disabled = false;
      message.replaceChildren(e instanceof Error ? e.message : String(e));
    });
  };
  const button = h("button", { type: "button", class: "confirm-licence button frame pressable primary", onclick: confirm }, "confirm");
  parts.push(field("label", label), button);
  return parts;
}

// view/ui/src/pack.ts
function packPath(key, kind) {
  const path = `/p/${encodeURIComponent(key)}`;
  return kind === undefined || kind === "" ? path : `${path}?${new URLSearchParams({ kind })}`;
}
function keyOfPackPath(pathname) {
  const m = pathname.match(/^\/p\/([^/]+)$/);
  if (m === null)
    return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}
function kindOfPackSearch(search) {
  const kind = new URLSearchParams(search).get("kind") ?? "";
  return kind === "" ? undefined : kind;
}
var PACK_KEYS = [
  ["arrows", "move"],
  ["enter", "open"],
  ["space", "play"],
  ["x", "put in bag"],
  ["esc", "back"]
];
function nestedPacks(key, all) {
  return all.filter((p) => p.key.startsWith(`${key}!/`)).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}
function insideText(packs, notIndexed) {
  const parts = [];
  if (packs > 0)
    parts.push(`${numberText(packs)} ${packs === 1 ? "pack" : "packs"}`);
  if (notIndexed > 0)
    parts.push(`${numberText(notIndexed)} not indexed`);
  return parts.join(", ");
}
function assetsText(n) {
  return `${numberText(n)} ${n === 1 ? "asset" : "assets"}`;
}
function createPackPage(p, all, opts) {
  const tabs = h("div", { class: "tabs-slot" });
  const count = h("span", { class: "count" });
  const message = h("p", { class: "message" });
  const heading = h("div", { class: "heading" }, sprite("jar"), h("h2", {}, p.name), count);
  const main = h("div", { class: "pack-main" }, tabs, h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, heading, message, opts.grid));
  const legend = panel("keys", "keys", null, ...PACK_KEYS.map(([k, d]) => keyRow(k, d)));
  const side = h("aside", { class: "side" }, renderAbout(p, nestedPacks(p.key, all), message, opts.follow), renderLicence(p, message), legend);
  let picked = null;
  const page = {
    key: p.key,
    element: h("section", { class: "pack", "data-key": p.key }, main, side),
    showSearch(counts, total, kind) {
      tabs.replaceChildren(renderTabs(counts, kind, (k) => opts.follow(packPath(p.key, k))));
      count.replaceChildren(assetsText(total));
    },
    showVerb(verb) {
      setKeyDoes(legend, "x", verb);
    },
    showPicked(panel) {
      picked?.remove();
      picked = panel;
      if (panel !== null)
        side.prepend(panel);
    }
  };
  const counts = opts.counts ?? p.kinds;
  page.showSearch(counts, opts.total ?? (opts.kind === undefined ? KINDS.reduce((n, k) => n + (counts[k] ?? 0), 0) : counts[opts.kind] ?? 0), opts.kind);
  return page;
}
function renderAbout(p, nested, message, follow) {
  const rows = [
    ["kind", p.kind],
    ["size", sizeText(p.size)]
  ];
  const inside = insideText(nested.length, p.kinds.archive ?? 0);
  if (inside !== "")
    rows.push(["inside", inside]);
  if (p.error !== undefined)
    rows.push(["unreadable", p.error]);
  const facts = h("dl", { class: "facts" });
  for (const [term, value] of rows)
    facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  return panel("about", "about", null, facts, renderPackTags(p, message, follow), renderNested(nested, follow));
}
function renderPackTags(p, message, follow) {
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", class: "tag-input", "aria-label": "tag the pack" });
  const edit = (words, remove) => {
    putPackTags(p.key, remove ? { words, remove } : { words }).then((after) => {
      message.replaceChildren();
      if (!remove)
        input.value = "";
      draw(after);
    }).catch((e) => message.replaceChildren(e instanceof Error ? e.message : String(e)));
  };
  const draw = (now) => {
    list.replaceChildren(...now.tags.map((t) => h("span", { class: "tag mark frame", "data-tag": t }, appLink(urlOfQuery({ q: "", tag: t }), "tag-search", t, follow), h("button", { type: "button", class: "tag-remove", "aria-label": `remove ${t}`, onclick: () => edit([t], true) }, icon("remove")))));
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter")
      return;
    const words = tagWords(input.value);
    if (words.length > 0)
      edit(words, false);
  });
  draw(p);
  return h("div", { class: "tags" }, list, field("add", input, keycap("enter")));
}
function renderNested(packs, follow) {
  const link = (p) => p.error === undefined ? appLink(packPath(p.key), "nested-pack", p.name, follow) : appLink(packPath(p.key), "nested-pack unreadable", `${p.name} (unreadable)`, follow);
  return h("div", { class: "nested" }, ...packs.map(link));
}
function appLink(path, cls, text, follow) {
  return h("a", {
    class: cls,
    href: path,
    onclick: (e) => {
      if (!(e instanceof MouseEvent) || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
        return;
      e.preventDefault();
      follow(path);
    }
  }, text);
}

// view/ui/src/find_typing.ts
var PAUSE = 150;
function typedQuery(pathname, search, words) {
  if (pathname === "/")
    return { ...queryOfURL(search), q: words };
  const pack = keyOfPackPath(pathname);
  if (pack === null)
    return { q: words };
  const q = { q: words, pack };
  const kind = kindOfPackSearch(search);
  if (kind !== undefined)
    q.kind = kind;
  return q;
}
function createFindTyping(opts, pause = PAUSE) {
  let timer;
  let burst = false;
  function drop() {
    if (timer !== undefined)
      clearTimeout(timer);
    timer = undefined;
  }
  function commit(words, typed) {
    drop();
    const { pathname, search } = opts.here();
    const path = urlOfQuery(typedQuery(pathname, search, words));
    const same = path === pathname + search;
    if (typed && same)
      return;
    opts.show(path, burst || same);
    burst = typed;
  }
  return {
    typed(words) {
      drop();
      timer = setTimeout(() => commit(words, true), pause);
    },
    entered(words) {
      commit(words, false);
    },
    end() {
      drop();
      burst = false;
    }
  };
}

// view/ui/src/grid_layout.ts
var TILES = { width: 128, height: 152, gap: 16 };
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

// view/ui/src/grid_mouse.ts
function modified(e) {
  return e.ctrlKey || e.metaKey || e.altKey || e.button > 0;
}
function listenTile(el, index, mouse) {
  el.addEventListener("mousedown", (e) => {
    const m = e;
    if (!m.shiftKey || modified(m))
      return;
    e.preventDefault();
    const held = document.activeElement;
    if (held instanceof HTMLElement && !held.classList.contains("tile"))
      held.blur();
  });
  el.addEventListener("click", (e) => {
    const m = e;
    if (modified(m))
      return;
    e.preventDefault();
    if (m.shiftKey)
      mouse.extend(index);
    else
      mouse.select(index);
  });
  el.addEventListener("dblclick", (e) => {
    const m = e;
    if (modified(m) || m.shiftKey)
      return;
    mouse.select(index);
    mouse.open(index);
  });
}

// view/ui/src/grid_pick.ts
function createPicking(opts) {
  let selected = -1;
  let anchor = -1;
  let picks = 0;
  let told = [-1, -1];
  const range = () => selected < 0 ? [-1, -1] : [Math.min(anchor, selected), Math.max(anchor, selected)];
  const valid = (index) => index >= 0 && index < opts.hits().length;
  function picked() {
    const [lo, hi] = range();
    return lo < 0 ? [] : opts.hits().slice(lo, hi + 1);
  }
  function settle(before, fresh = false) {
    opts.marked();
    if (selected !== before || fresh)
      opts.chosen?.(selected < 0 ? null : opts.hits()[selected]);
    const now = range();
    if (now[0] === told[0] && now[1] === told[1] && (!fresh || now[0] < 0))
      return;
    told = now;
    opts.picked?.(picked());
  }
  const picking = {
    get selected() {
      return selected;
    },
    get picks() {
      return picks;
    },
    get picked() {
      return picked();
    },
    isPicked(index) {
      const [lo, hi] = range();
      return lo >= 0 && index >= lo && index <= hi;
    },
    select(index) {
      picks++;
      const before = selected;
      selected = valid(index) ? index : -1;
      anchor = selected;
      settle(before);
    },
    extend(index) {
      if (selected < 0 || !valid(index)) {
        picking.select(index);
        return;
      }
      picks++;
      const before = selected;
      selected = index;
      settle(before);
    },
    collapse() {
      if (anchor === selected)
        return false;
      anchor = selected;
      settle(selected);
      return true;
    },
    drop() {
      const before = selected;
      selected = -1;
      anchor = -1;
      if (before >= 0)
        opts.chosen?.(null);
      if (told[0] < 0)
        return;
      told = [-1, -1];
      opts.picked?.([]);
    },
    restarted() {
      if (!valid(selected))
        selected = -1;
      anchor = selected;
      settle(selected, true);
    }
  };
  return picking;
}

// view/ui/src/grid_reach.ts
async function seekIn(r, id, limit, going) {
  const mine = r.search();
  const before = r.picks();
  try {
    for (;; ) {
      const index = r.indexOf(id);
      if (index >= 0)
        return index;
      r.seeking(true);
      if (!await r.more(limit))
        return -1;
      if (mine !== r.search() || r.picks() !== before || !going())
        return -1;
    }
  } finally {
    if (mine === r.search())
      r.seeking(false);
  }
}
async function hitAtIn(r, index, limit) {
  const mine = r.search();
  for (;; ) {
    const hit = r.loaded(index);
    if (hit !== null || index < 0)
      return hit;
    if (!await r.more(limit) || mine !== r.search())
      return null;
  }
}

// view/ui/src/grid.ts
function viewOfGrid(el) {
  const rows = el.firstElementChild;
  return { scrollTop: el.scrollTop, width: rows instanceof HTMLElement ? rows.clientWidth : el.clientWidth, height: el.clientHeight };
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
  let seeking = false;
  let drawnColumns = 0;
  const drawn = new Map;
  function columns() {
    return columnsFor(view.width, tiles);
  }
  const inBag = opts.inBag ?? (() => false);
  const picking = createPicking({ hits: () => hits, marked: markAll, chosen: opts.chosen, picked: opts.picked });
  function markAll() {
    for (const [i, el] of drawn)
      markTile(el, picking.isPicked(i), inBag(hits[i].id));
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
    showLoading(seeking || cursor !== undefined && range.end * cols > hits.length && hits.length < total);
    for (const [i, el] of drawn) {
      if (i < first || i >= end) {
        el.remove();
        drawn.delete(i);
      }
    }
    for (let i = first;i < end; i++) {
      if (drawn.has(i))
        continue;
      const el = renderTile(hits[i], i, inBag(hits[i].id), opts.thumbs);
      const at = tileAt(i, cols, tiles);
      el.style.left = `${at.x}px`;
      el.style.top = `${at.y}px`;
      listenTile(el, i, { select: picking.select, extend: picking.extend, open: (index) => opts.open(hits[index]) });
      markTile(el, picking.isPicked(i), inBag(hits[i].id));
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
  function reveal() {
    const top = scrollToShow(picking.selected, columns(), view.scrollTop, view.height, tiles);
    if (top === view.scrollTop)
      return;
    element.scrollTop = top;
    view = { ...view, scrollTop: top };
    draw();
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
      if (restart)
        picking.restarted();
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
  const indexOf = (id) => hits.findIndex((a) => a.id === id);
  const reach = {
    indexOf,
    loaded: (index) => index >= 0 && index < hits.length ? hits[index] : null,
    async more(limit) {
      if (cursor === undefined && fetching === null)
        return false;
      await (fetching ?? (fetching = fetchNext(cursor ?? "", limit)));
      return true;
    },
    search: () => search,
    picks: () => picking.picks,
    seeking(on) {
      seeking = on;
      if (on)
        showLoading(true);
      else
        draw();
    }
  };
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
      return picking.selected;
    },
    get picks() {
      return picking.picks;
    },
    get picked() {
      return picking.picked;
    },
    extend: picking.extend,
    collapse: picking.collapse,
    get selectedAsset() {
      return hits[picking.selected] ?? null;
    },
    show(first, next) {
      search++;
      fetching = null;
      clear();
      loading.remove();
      hits = first.hits.slice();
      total = first.total;
      cursor = first.next;
      seeking = false;
      fetchPage = next;
      rows.style.height = `${totalHeight(Math.max(total, hits.length), columns(), tiles)}px`;
      picking.drop();
    },
    update,
    select: picking.select,
    selectID(id) {
      const index = indexOf(id);
      picking.select(index);
      if (index >= 0)
        reveal();
      return index >= 0;
    },
    seek: (id, going = () => true) => seekIn(reach, id, maxPage, going),
    indexOf,
    hitAt: (index) => hitAtIn(reach, index, page),
    markBag: markAll,
    key(key, extend = false) {
      const selected = picking.selected;
      if (key === "Enter") {
        if (selected < 0)
          return false;
        opts.open(hits[selected]);
        return true;
      }
      if (key === "Escape")
        return picking.collapse();
      if (!ARROWS.has(key) || hits.length === 0)
        return false;
      (extend ? picking.extend : picking.select)(moveSelection(selected, key, columns(), hits.length));
      reveal();
      return true;
    }
  };
}

// view/ui/src/grid_player.ts
function createGridPlayer(playing, failed) {
  const element = h("audio", { class: "player", preload: "none" });
  const playingID = () => element.paused ? null : decodeURIComponent((element.getAttribute("src") ?? "").replace(/^\/raw\//, ""));
  for (const type of ["play", "pause", "ended"])
    element.addEventListener(type, () => playing(playingID()));
  return {
    element,
    play(a) {
      const src = `/raw/${encodeURIComponent(a.id)}`;
      if (element.getAttribute("src") === src && !element.paused) {
        element.pause();
        element.currentTime = 0;
        return;
      }
      element.setAttribute("src", src);
      element.play().catch(failed);
    }
  };
}

// view/ui/src/grid_spot.ts
function queryOf(page) {
  const at = page.indexOf("?");
  const path = at < 0 ? page : page.slice(0, at);
  if (path !== "/" && !/^\/p\/[^/]+$/.test(path))
    return null;
  const params = new URLSearchParams(at < 0 ? "" : page.slice(at));
  return JSON.stringify([path, ...["q", "pack", "tag"].map((k) => params.get(k) ?? "")]);
}
function sameQuery(a, b) {
  const qa = queryOf(a);
  return qa !== null && qa === queryOf(b);
}
function tabHolds(kind, a) {
  return kind === undefined || kind === "" || a.kind === kind;
}
function createSpots(grid) {
  const spots = new Map;
  let carried = null;
  let placing = 0;
  let settled = true;
  let picked = 0;
  function scroll(top) {
    grid.element.scrollTop = top;
  }
  return {
    leave(page, to) {
      if (!settled && queryOf(to) === null) {
        placing++;
        settled = true;
      }
      if (!settled && grid.picks === picked)
        return;
      carried = grid.selectedAsset;
      if (page === "" || !grid.element.isConnected)
        return;
      spots.set(page, { scroll: grid.element.scrollTop, id: carried?.id ?? "" });
    },
    async place(from, to, kind, current) {
      if (!sameQuery(from, to)) {
        spots.clear();
        carried = null;
      }
      const kept = spots.get(to) ?? { scroll: 0, id: "" };
      const carry = carried !== null && tabHolds(kind, carried) ? carried.id : "";
      const mine = ++placing;
      settled = false;
      picked = grid.picks;
      try {
        scroll(kept.scroll);
        grid.update(viewOfGrid(grid.element)).catch(() => {
          return;
        });
        const going = () => mine === placing && current() && grid.picks === picked;
        for (const id of [carry, kept.id]) {
          if (id === "")
            continue;
          const index = await grid.seek(id, going);
          if (!going())
            break;
          if (index < 0)
            continue;
          await grid.update(viewOfGrid(grid.element));
          if (!going())
            break;
          if (id === carry)
            grid.selectID(id);
          else
            grid.select(index);
          break;
        }
      } finally {
        if (mine === placing)
          settled = true;
      }
      if (mine === placing && current())
        await grid.update(viewOfGrid(grid.element));
    },
    back(page) {
      const spot = spots.get(page) ?? { scroll: 0, id: "" };
      scroll(spot.scroll);
      const drawn = grid.update(viewOfGrid(grid.element));
      const now = grid.selectedAsset;
      if (now !== null && now.id !== spot.id) {
        grid.selectID(now.id);
        spots.set(page, { scroll: grid.element.scrollTop, id: now.id });
      }
      grid.element.querySelector(".tile.selected")?.focus({ preventScroll: true });
      return drawn;
    }
  };
}

// view/ui/src/screen_keys.ts
function listenScreenKeys(k) {
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || focusedKey(e))
      return;
    if (answer(k, e))
      e.preventDefault();
  });
}
function answer(k, e) {
  const { grid } = k;
  if (location.pathname.startsWith("/shortlists/"))
    return k.auditionPage()?.key(e.key) ?? false;
  if (location.pathname === "/shortlists")
    return false;
  if (location.pathname.startsWith("/a/")) {
    if (e.key === "Escape")
      k.back();
    else if (!k.stepper.key(e.key) && k.assetPage()?.key(e.key) !== true)
      return false;
    return true;
  }
  if (e.key === "/") {
    k.find.focus();
    return true;
  }
  const leaves = location.pathname === "/export" || keyOfPackPath(location.pathname) !== null;
  if (e.key === "Escape" && location.pathname !== "/export" && grid.key("Escape"))
    return true;
  if (e.key === "Escape" && leaves) {
    k.back();
    return true;
  }
  if (location.pathname === "/export")
    return false;
  const a = grid.selectedAsset ?? k.side.shown;
  if (e.key === "x") {
    const many = grid.picked;
    if (many.length > 1)
      k.bag.togglePicked(many.map((p) => p.id));
    else if (a !== null)
      k.bag.toggle(a.id);
    return true;
  }
  if (e.key === " " && a !== null && a.kind === "audio") {
    k.play(a);
    return true;
  }
  if (e.key === "Enter" && grid.selected < 0 && a !== null) {
    k.open(a);
    return true;
  }
  return grid.key(e.key, e.shiftKey);
}

// view/ui/src/search.ts
function createSearchPanel(opts) {
  const count = h("h2", { class: "count" });
  const mark = h("span", { class: "mark-slot" });
  const tabs = h("div", { class: "tabs-slot" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" });
  let shown = { q: "" };
  return {
    tabs,
    panel,
    counted(total) {
      count.replaceChildren(headingText(shown, total));
    },
    showMark(q) {
      mark.replaceChildren(renderTagMark(q.tag, () => opts.go({ ...q, tag: undefined })));
    },
    showResults(q, counts, total) {
      shown = q;
      tabs.replaceChildren(renderTabs(counts, q.kind, (kind) => opts.go({ ...q, kind })));
      count.replaceChildren(headingText(q, total));
      const nothing = everyAsset(q) ? "no assets" : nothingText(q.q.trim() || (q.tag ?? ""));
      const body = total === 0 ? h("p", { class: "nothing" }, nothing) : opts.grid;
      panel.replaceChildren(h("div", { class: "panel-head" }, count, mark), body);
      opts.keys(total > 0);
    }
  };
}

// view/ui/src/audition.ts
function audition(initial, opts) {
  let data = initial;
  let index = 0;
  let viewer = null;
  let closing = false;
  let left = false;
  let activeID;
  let preview = null;
  const element = h("section", { class: "audition" });
  const message = h("p", { class: "message" });
  const heading = h("div", { class: "heading" });
  const strip = h("div", { class: "shortlist-items" });
  const side = h("aside", { class: "audition-side" });
  const main = h("div", { class: "audition-main" }, heading, message, ...data.note ? [h("p", { class: "shortlist-note frame" }, data.note)] : [], strip);
  element.append(main, side);
  const fail = (e) => !left && message.replaceChildren(e instanceof Error ? e.message : String(e));
  const update = async (method, suffix, body) => {
    try {
      const next = await updateShortlist(data.name, suffix, method, body);
      opts.counted();
      if (left)
        return;
      data = next;
      message.replaceChildren();
      draw();
    } catch (e) {
      fail(e);
    }
  };
  const decide = (which) => {
    const item = data.items[index];
    if (!item || data.closed || closing)
      return;
    const body = {
      pick: [],
      reject: [],
      reset: []
    };
    body[which].push(item.id);
    update("PUT", "/decide", body);
  };
  const key = (k) => {
    const item = data.items[index];
    if (k === "Escape")
      opts.follow("/shortlists");
    else if (k === "ArrowLeft" || k === "ArrowRight") {
      index = Math.max(0, Math.min(data.items.length - 1, index + (k === "ArrowLeft" ? -1 : 1)));
      message.replaceChildren();
      draw();
    } else if (k === "p")
      decide("pick");
    else if (k === "r")
      decide("reject");
    else if (k === "u")
      decide("reset");
    else if (k === " " && viewer?.toggle)
      viewer.toggle();
    else if (k === "x" && item?.asset) {
      opts.toggle(item.id);
      draw();
    } else
      return false;
    return true;
  };
  const button = (label, click, disabled = false) => {
    const b = h("button", { type: "button", class: "button frame pressable", onclick: click }, label);
    b.disabled = disabled;
    return b;
  };
  const draw = () => {
    if (left)
      return;
    const item = data.items[index];
    if (preview === null || activeID !== item?.id) {
      viewer?.leave();
      viewer = null;
      activeID = item?.id;
      const next = item?.asset ? (viewer = viewerOf(item.asset, {
        failed: fail,
        playable: () => draw()
      })).element : h("div", { class: "viewer frame none" }, "no preview", h("p", {}, "missing asset"));
      if (preview)
        preview.replaceWith(next);
      else
        main.insertBefore(next, strip);
      preview = next;
    }
    const keys = panel("keys", "keys", null);
    const drawKeys = () => {
      keys.replaceChildren(h("div", { class: "heading" }, h("h2", {}, "keys")), ...[
        ["←", "previous"],
        ["→", "next"],
        ...!data.closed ? [
          ["p", "pick"],
          ["r", "reject"],
          ["u", "reset"]
        ] : [],
        ...viewer?.toggle ? [["space", "play"]] : [],
        ...item?.asset ? [["x", bagVerb(opts.has(item.id))]] : [],
        ["esc", "back"]
      ].map(([k, v]) => keyRow(k, v)));
    };
    drawKeys();
    const facts = item?.asset ? assetFacts(item.asset).map(([k, v]) => h("div", { class: "shortlist-fact" }, h("span", {}, k), h("span", {}, v))) : [h("p", {}, item?.locator ?? "no items")];
    const itemPanel = panel("shortlist-item", "item", null, ...facts, h("div", { class: "shortlist-actions" }, button("pick", () => decide("pick"), data.closed || closing || !item), button("reject", () => decide("reject"), data.closed || closing || !item), button("reset", () => decide("reset"), data.closed || closing || !item), button(bagVerb(!!item && opts.has(item.id)), () => {
      if (item) {
        opts.toggle(item.id);
        draw();
      }
    }, !item?.asset)));
    const counts = ["picked", "rejected", "pending"].map((s) => `${data.items.filter((i) => i.status === s).length} ${s}`).join(" · ");
    const summary = panel("shortlist-summary", "shortlist", null, h("p", {}, counts), button("send picked to bag", () => {
      for (const i of data.items)
        if (i.status === "picked" && i.asset)
          opts.showBag(addToSelection(sessionStorage, i.id));
      draw();
    }), button("close shortlist", () => {
      closing = true;
      draw();
      update("POST", "/close").finally(() => {
        closing = false;
        draw();
      });
    }, data.closed || closing));
    const rows = data.items.map((i, n) => {
      const row = button(`${i.status} · ${i.asset?.path ?? i.locator}`, () => {
        index = n;
        message.replaceChildren();
        draw();
      });
      if (n === index)
        row.setAttribute("aria-current", "true");
      return row;
    });
    heading.replaceChildren(h("h1", {}, data.name), h("span", {}, `${data.closed ? "closed · " : ""}${data.items.length ? index + 1 : 0} / ${data.items.length}`));
    strip.replaceChildren(...rows);
    side.replaceChildren(itemPanel, summary, keys);
  };
  draw();
  return {
    element,
    key,
    leave: () => {
      left = true;
      viewer?.leave();
      viewer = null;
    }
  };
}

// view/ui/src/shortlists.ts
async function shortlistCount() {
  return (await fetchShortlists()).shortlists.length;
}
async function loadShortlistScreen(name, opts) {
  if (name === null)
    return { element: await shortlistList(opts.follow), audition: null };
  const page = audition(await loadShortlist(name), opts);
  return { element: page.element, audition: page };
}
async function shortlistList(follow) {
  const list = h("div", { class: "shortlist-list" });
  const toggle = h("input", { type: "checkbox" });
  let generation = 0;
  const error = h("p", { class: "message" });
  const draw = async () => {
    const mine = ++generation;
    try {
      const data = await fetchShortlists(toggle.checked);
      if (mine !== generation)
        return;
      error.replaceChildren();
      list.replaceChildren(...data.shortlists.map((s) => {
        const path = `/shortlists/${encodeURIComponent(s.name)}`;
        return h("a", {
          class: "shortlist-row frame",
          href: path,
          onclick: (e) => {
            e.preventDefault();
            follow(path);
          }
        }, h("strong", {}, s.name), h("span", {}, s.closed ? "closed" : "open"), h("span", {}, `${s.picked} picked · ${s.rejected} rejected · ${s.pending} pending`), h("span", {}, s.note ?? ""));
      }));
    } catch (e) {
      if (mine === generation)
        error.replaceChildren(e instanceof Error ? e.message : String(e));
    }
  };
  toggle.addEventListener("change", () => {
    draw();
  });
  await draw();
  return h("section", { class: "shortlists" }, h("h1", {}, "shortlists"), h("label", {}, toggle, " include closed"), error, list);
}

// view/ui/src/chosen.ts
function kindText(a) {
  if (a.width !== undefined && a.height !== undefined)
    return `${a.kind} · ${a.width} × ${a.height}`;
  if (a.duration_ms !== undefined)
    return `${a.kind} · ${durationText(a.duration_ms)}`;
  return a.kind;
}
function licenceText(p) {
  const l = p.licence;
  if (l === null)
    return "not confirmed";
  if (l.label !== undefined && l.label !== "")
    return l.label;
  if (l.file !== undefined)
    return baseName(l.file);
  return "no licence file";
}
function renderChosen(a, p, opts, playing, inBag = false) {
  const facts = h("dl", { class: "facts" });
  const rows = [
    ["kind", kindText(a)],
    ["pack", p?.name ?? a.pack_name ?? a.pack],
    ["licence", p === null ? "unknown" : licenceText(p)]
  ];
  for (const [term, value] of rows)
    facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  const section = panel("chosen", baseName(a.path), null, facts, h("div", { class: "actions" }, a.kind === "audio" ? actionButton("play", playing ? "stop" : "play", "space", () => opts.play(a)) : actionButton("open", "open", "enter", () => opts.open(a)), actionButton("put-in-bag", bagVerb(inBag), "x", () => opts.put(a))));
  section.setAttribute("data-id", a.id);
  return section;
}

// view/ui/src/side.ts
var BAG_SLOTS = 10;
var RESULT_KEYS = [
  ["/", "find"],
  ["arrows", "move"],
  ["enter", "open"],
  ["space", "play"],
  ["x", "put in bag"]
];
function bagSlotCount(n) {
  return Math.max(BAG_SLOTS, Math.ceil(n / 5) * 5);
}
function bagFace(a) {
  if (a.kind === "image")
    return thumbOf(a, baseName(a.path), 40);
  if (a.kind === "font")
    return h("span", { class: "bag-font" }, "Aa");
  return icon(KINDS.includes(a.kind) ? a.kind : "other");
}
function bagSlot(id, a) {
  if (id === null)
    return h("div", { class: "bag-slot frame" });
  const face = a === undefined ? [] : [bagFace(a)];
  const cls = a?.kind === "image" ? "bag-slot frame filled image" : "bag-slot frame filled";
  return h("div", { class: cls, "data-id": id, title: a === undefined ? id : baseName(a.path) }, ...face);
}
function createSide(opts) {
  const element = h("aside", { class: "side" });
  const known = new Map;
  const packsRead = new Map;
  let chosenAsset = null;
  let chosenPack = null;
  let playingID = null;
  let chosen = null;
  let many = [];
  let picked = null;
  let current = null;
  let results = false;
  let bag = h("section", {});
  let keys = h("section", {});
  const inBag = (id) => opts.inBag?.(id) === true;
  let choosing = 0;
  let bagging = 0;
  const place = h("div", { class: "chosen-place", "aria-hidden": "true" });
  function draw() {
    element.replaceChildren(picked ?? chosen ?? place, bag, keys);
  }
  function drawPicked() {
    const these = many;
    picked = these.length > 1 ? renderPicked(these, pickedVerb(these, inBag), () => opts.putPicked?.(these)) : null;
  }
  function drawChosen() {
    if (chosenAsset !== null)
      chosen = renderChosen(chosenAsset, chosenPack, opts, playingID === chosenAsset.id, inBag(chosenAsset.id));
  }
  function drawKeys() {
    const x = many.length > 1 ? pickedVerb(many, inBag) : bagVerb(current !== null && inBag(current.id));
    const rows = (results ? RESULT_KEYS : RESULT_KEYS.slice(0, 1)).map(([k, d]) => [k, k === "x" ? x : d]);
    keys = panel("keys", "keys", null, ...rows.map(([k, d]) => keyRow(k, d)));
    draw();
  }
  function openBagged(id) {
    const a = known.get(id);
    if (a !== undefined)
      opts.open(a);
    else
      opts.follow(`/a/${encodeURIComponent(id)}`);
  }
  function pickBagged(id) {
    if (opts.pick?.(id) === true)
      return;
    const a = known.get(id);
    if (a !== undefined)
      side.choose(a);
  }
  function takeOutAt(e, id, index, takeOut) {
    e.stopPropagation();
    if (e.detail > 1)
      return;
    takeOut(id);
    if (e.detail !== 0)
      return;
    (takeOuts[Math.min(index, takeOuts.length - 1)] ?? bagHeading).focus();
  }
  function heldSlot(id, index) {
    const el = bagSlot(id, known.get(id));
    el.addEventListener("click", () => pickBagged(id));
    el.addEventListener("dblclick", () => openBagged(id));
    const takeOut = opts.takeOut;
    if (takeOut === undefined)
      return el;
    const out = h("button", {
      type: "button",
      class: "take-out",
      title: "take out",
      "aria-label": "take out",
      onclick: (e) => takeOutAt(e, id, index, takeOut),
      ondblclick: (e) => e.stopPropagation()
    }, h("span", { class: "take-out-face" }, icon("remove")));
    el.append(out);
    takeOuts.push(out);
    return el;
  }
  let takeOuts = [];
  let bagHeading = h("h2", {});
  function drawBag(ids) {
    takeOuts = [];
    const slots = [];
    for (let i = 0;i < bagSlotCount(ids.length); i++)
      slots.push(i < ids.length ? heldSlot(ids[i], i) : bagSlot(null, undefined));
    const go = h("a", { class: "export-link button frame pressable primary", href: "/export", onclick: (e) => {
      e.preventDefault();
      opts.follow("/export");
    } }, "export to a game");
    bagHeading = h("h2", { tabindex: "-1" }, "bag");
    const head = h("div", { class: "heading" }, bagHeading, h("span", { class: "bag-count" }, numberText(ids.length)));
    bag = h("section", { class: "bag frame" }, head, h("div", { class: "bag-grid" }, ...slots), go);
    draw();
  }
  const side = {
    element,
    get shown() {
      return element.isConnected && chosen !== null ? chosenAsset : null;
    },
    choose(a) {
      const mine = ++choosing;
      current = a;
      drawKeys();
      if (a === null) {
        chosen = null;
        chosenAsset = null;
        draw();
        return;
      }
      known.set(a.id, a);
      side.packOf(a.pack).then((p) => {
        if (mine !== choosing)
          return;
        chosenAsset = a;
        chosenPack = p;
        drawChosen();
        draw();
      });
    },
    playing(id) {
      playingID = id;
      if (chosenAsset === null || chosenAsset.kind !== "audio")
        return;
      drawChosen();
      draw();
    },
    packOf(key) {
      let read = packsRead.get(key);
      if (read === undefined) {
        read = opts.packInfo(key).then((p) => p, () => {
          packsRead.delete(key);
          return null;
        });
        packsRead.set(key, read);
      }
      return read;
    },
    forgetPacks() {
      packsRead.clear();
    },
    showBag(ids) {
      const mine = ++bagging;
      drawChosen();
      drawPicked();
      drawBag(ids);
      drawKeys();
      const missing = ids.filter((id) => !known.has(id));
      if (missing.length === 0)
        return;
      Promise.all(missing.map((id) => opts.asset(id).then((a) => known.set(a.id, a), () => {
        return;
      }))).then(() => {
        if (mine === bagging)
          drawBag(ids);
      });
    },
    showPicked(assets) {
      many = assets;
      drawPicked();
      drawKeys();
    },
    showKeys(on) {
      results = on;
      drawKeys();
    }
  };
  side.showBag([]);
  side.showKeys(false);
  return side;
}

// view/ui/src/thumb_queue.ts
var AT_ONCE = 2;
function createThumbQueue() {
  const jobs = new Map;
  const waiting = [];
  const failed = new Set;
  let running = 0;
  function make(a, format, place) {
    if (failed.has(a.id))
      return Promise.resolve(false);
    let job = jobs.get(a.id);
    if (job === undefined) {
      let finish = () => {
        return;
      };
      const done = new Promise((resolve) => finish = resolve);
      job = { asset: a, format, places: [], done, finish };
      jobs.set(a.id, job);
      waiting.push(job);
    }
    job.places.push(place);
    queueMicrotask(next);
    return job.done;
  }
  function next() {
    while (running < AT_ONCE) {
      const job = waiting.shift();
      if (job === undefined)
        return;
      if (!job.places.some((p) => p.isConnected)) {
        end(job, false);
        continue;
      }
      running++;
      draw(job).then(() => end(job, true), () => {
        failed.add(job.asset.id);
        end(job, false);
      }).finally(() => {
        running--;
        next();
      });
    }
  }
  function end(job, made) {
    jobs.delete(job.asset.id);
    job.finish(made);
  }
  async function draw(job) {
    const bundle = await import(BUNDLE);
    const res = await fetch(`/raw/${encodeURIComponent(job.asset.id)}`);
    if (!res.ok)
      throw new Error(`${res.status} ${res.statusText}`);
    const png = await bundle.snapshot(await res.arrayBuffer(), job.format);
    await keep(job.asset.id, png);
  }
  async function keep(id, png) {
    await putThumb(id, { png: await base64Of(png) });
  }
  return { make, keep };
}
function base64Of(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader;
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// view/ui/src/title.ts
var APP = "burk";
function titled(name) {
  return `${name} · ${APP}`;
}
function assetTitle(a) {
  return titled(baseName(a.path));
}
function searchTitle(search) {
  const q = queryOfURL(search);
  const words = q.q.trim();
  if (words !== "")
    return titled(words);
  if (q.tag !== undefined)
    return titled(`tag ${q.tag}`);
  return titled("every asset");
}
function routeTitle(pathname, search, packs, held) {
  const id = assetOfPath(pathname);
  if (id !== "")
    return held?.id === id ? assetTitle(held) : APP;
  const key = keyOfPackPath(pathname);
  if (key !== null) {
    const name = packs.find((p) => p.key === key)?.name;
    return name === undefined ? APP : titled(name);
  }
  if (pathname === "/shortlists")
    return titled("shortlists");
  if (pathname.startsWith("/shortlists/"))
    return titled(shortlistName(pathname));
  if (pathname === "/export")
    return titled("export");
  return searchTitle(search);
}
function shortlistName(pathname) {
  const segment = pathname.slice(12);
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

// view/ui/src/tray_row.ts
function trayRow(item, packName, folder, on) {
  const a = item.asset;
  const target = h("span", { class: "target" });
  const where = h("span", { class: "tray-where" }, target);
  const outcome = h("span", { class: "outcome mark frame" });
  const input = h("input", { type: "text", class: "folder", placeholder: "its kind's", "aria-label": "folder" });
  input.value = folder;
  let sent = folder;
  const send = () => {
    if (input.value === sent)
      return;
    sent = input.value;
    on.folder(input.value);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter")
      send();
  });
  input.addEventListener("change", send);
  const path = `/a/${encodeURIComponent(item.id)}`;
  const name = h("a", {
    class: "tray-name",
    href: path,
    onclick: (e) => {
      e.preventDefault();
      on.follow(path);
    }
  }, a === null ? item.id : baseName(a.path));
  const slot = h("div", { class: a?.kind === "image" ? "tray-slot frame image" : "tray-slot frame" }, ...a === null ? [] : [bagFace(a)]);
  const text = h("div", { class: "tray-text" }, name, h("span", { class: "tray-pack" }, a === null ? "gone from the index" : packName));
  const remove = h("button", { type: "button", class: "remove button frame pressable", onclick: on.remove }, "remove");
  const el = h("div", { class: "tray-item", "data-id": item.id }, slot, text, field("folder", input), where, outcome, remove);
  return {
    el,
    show(step) {
      target.replaceChildren(step?.file ?? "");
      const owner = step === undefined ? "" : ownerText(step);
      where.replaceChildren(target, ...owner === "" ? [] : [h("span", { class: "owner" }, owner)]);
      where.title = owner === "" ? step?.file ?? "" : `${step?.file ?? ""} · ${owner}`;
      outcome.replaceChildren(step?.outcome ?? "");
      outcome.setAttribute("class", step === undefined ? "outcome mark frame" : `outcome mark frame ${step.outcome.replace(" ", "-")}`);
    }
  };
}

// view/ui/src/tray_page.ts
var TRAY_KEYS = [["esc", "back"]];
async function loadTray(ids, listing) {
  const items = Promise.all(ids.map((id) => asset(id).then((a) => ({ id, asset: a }), () => ({ id, asset: null }))));
  const list = games().catch((e) => e instanceof Error ? e : new Error(String(e)));
  const names = listing.then((ps) => new Map(ps.map((p) => [p.key, p.name])), () => new Map);
  const [i, l, n] = await Promise.all([items, list, names]);
  return { items: i, list: l, names: n };
}
function gameFolder(folder, game) {
  const base = folder.replace(/\/+$/, "");
  return game === "" ? folder : `${base}/${game}/assets`;
}
function renderTrayPage(tray, opts) {
  const { items, list } = tray;
  const store = opts.store;
  const message = h("p", { class: "tray-message" });
  const facts = h("dl", { class: "facts" });
  const run = h("button", { type: "button", class: "export-run button frame pressable", disabled: "" }, "export");
  const emptyBag = h("button", { type: "button", class: "empty-bag button frame pressable" }, "empty the bag");
  const planPanel = panel("plan", "plan", null, facts, message, run);
  const picker = h("select", { class: "game-picker", "aria-label": "game" });
  const games = list instanceof Error ? [] : list.games;
  let game = chosenGame(store, games);
  picker.append(h("option", { value: "" }, games.length === 0 ? "no game" : "choose a game"));
  for (const g of games)
    picker.append(h("option", { value: g }, g));
  picker.value = game;
  const folder = h("span", { class: "tray-folder" });
  const showFolder = () => folder.replaceChildren(list instanceof Error ? "" : gameFolder(list.folder, game));
  const count = h("span", { class: "count" });
  const rows = new Map;
  const itemList = h("div", { class: "tray-items" });
  let planning = 0;
  const say = (text, cls = "") => {
    message.replaceChildren(text);
    message.setAttribute("class", cls === "" ? "tray-message" : `tray-message ${cls}`);
    if (cls === "done" && text !== "")
      planPanel.append(emptyBag);
    else
      emptyBag.remove();
  };
  const show = (plan) => {
    const steps = new Map((plan?.steps ?? []).map((st) => [st.id, st]));
    for (const [id, row] of rows)
      row.show(steps.get(id));
    facts.replaceChildren();
    if (plan !== null) {
      const n = planCounts(plan);
      for (const [term, value] of [["new", n.new], ["already there", n.there], ["conflict", n.conflict]]) {
        facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, String(value))));
      }
    }
    const on = plan !== null && canExport(plan);
    run.disabled = !on;
    run.classList.toggle("primary", on);
  };
  const ids = () => selectedIDs(store);
  let exporting = false;
  const plan = (note = "", cls = "done") => {
    if (exporting)
      return;
    const mine = ++planning;
    if (list instanceof Error) {
      show(null);
      say(list.message);
      return;
    }
    if (game === "" || ids().length === 0) {
      show(null);
      say(game === "" && ids().length > 0 ? CHOOSE_LINE : "", "choose");
      return;
    }
    exportPlan(exportRequestOf(game, ids(), foldersOf(store), true)).then((p) => {
      if (mine !== planning)
        return;
      show(p);
      if (planCounts(p).conflict > 0)
        say(CONFLICT_LINE);
      else
        say(note, note === "" ? "" : cls);
    }).catch((e) => {
      if (mine !== planning)
        return;
      show(null);
      say(e instanceof Error ? e.message : String(e));
    });
  };
  const exportNow = () => {
    run.disabled = true;
    exporting = true;
    ++planning;
    exportPlan(exportRequestOf(game, ids(), foldersOf(store), false)).then((p) => {
      exporting = false;
      plan(doneText(p.steps.filter((st) => st.outcome === "new").length, p.game));
    }).catch((e) => {
      exporting = false;
      plan(e instanceof Error ? e.message : String(e), "");
    });
  };
  picker.addEventListener("change", () => {
    game = picker.value;
    chooseGame(store, game);
    showFolder();
    plan();
  });
  run.addEventListener("click", exportNow);
  emptyBag.addEventListener("click", () => {
    emptySelection(store);
    opts.changed([]);
    for (const row of rows.values())
      row.el.remove();
    rows.clear();
    drawBody();
    plan();
  });
  const body = h("div", { class: "tray-body" });
  const drawBody = () => {
    const n = rows.size;
    if (n === 0)
      count.remove();
    else
      count.replaceChildren(filesText(n));
    body.replaceChildren(n === 0 ? h("div", { class: "tray-empty" }, h("h2", {}, "the bag is empty"), keyHint("x", "put in bag")) : itemList);
  };
  const folders = foldersOf(store);
  for (const item of items) {
    const row = trayRow(item, item.asset === null ? "" : tray.names.get(item.asset.pack) ?? item.asset.pack, folders[item.id] ?? "", {
      folder: (f) => {
        setFolder(store, item.id, f);
        plan();
      },
      remove: () => {
        opts.changed(removeFromSelection(store, item.id));
        rows.get(item.id)?.el.remove();
        rows.delete(item.id);
        drawBody();
        plan();
      },
      follow: opts.follow
    });
    rows.set(item.id, row);
    itemList.append(row.el);
  }
  const heading = h("div", { class: "heading" }, h("h2", {}, "export the bag"), count);
  drawBody();
  showFolder();
  plan();
  const main = h("div", { class: "panel frame" }, heading, h("div", { class: "tray-game" }, field("game", picker, h("span", { class: "field-arrow", "aria-hidden": "true" }, "▾")), folder), body);
  const side = h("aside", { class: "side" }, planPanel, panel("keys", "keys", null, ...TRAY_KEYS.map(([k, d]) => keyRow(k, d))));
  return h("section", { class: "tray" }, main, side);
}

// view/ui/src/main.ts
function boot() {
  const message = h("p", { class: "message" });
  const screen = h("main", {});
  const page = h("div", { class: "page" });
  let assetPage = null;
  let auditionPage = null;
  let packPage = null;
  const inBag = (id) => bag.has(id);
  const player = createGridPlayer((id) => side.playing(id), say);
  const side = createSide({
    open: openAsset,
    play: (a) => player.play(a),
    put: (a) => bag.toggle(a.id),
    inBag,
    follow,
    packInfo,
    asset,
    pick: (id) => grid.selectID(id),
    takeOut: (id) => bag.takeOut(id),
    putPicked: (as) => bag.togglePicked(as.map((a) => a.id))
  });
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
    inBag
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
  let listed = [];
  const listing = packs();
  let shown = 0;
  let gridPage = "";
  let gridCounts = {};
  let gridTotal = 0;
  function go(q) {
    follow(urlOfQuery(q));
  }
  function follow(path) {
    history.pushState({ followed: true }, "", path);
    route(true);
  }
  function here() {
    return location.pathname + location.search;
  }
  function openAsset(a) {
    const state = { grid: gridPage };
    history.pushState(state, "", `/a/${encodeURIComponent(a.id)}`);
    route(false);
  }
  function say(e) {
    const text = e instanceof Error ? e.message : String(e);
    if (assetPage !== null)
      assetPage.fail(text);
    else
      message.replaceChildren(text);
  }
  function redraw() {
    grid.update(viewOfGrid(grid.element)).catch(say);
  }
  function toUnreadable(key) {
    if (key === undefined || !listed.some((p) => p.key === key && p.error !== undefined))
      return false;
    history.replaceState(history.state, "", packPath(key));
    route(true);
    return true;
  }
  function showPackFilter(q) {
    bar.showPackFilter(renderPackFilter(listed, q.pack, (pack) => go({ ...q, q: bar.words.value, pack })));
  }
  async function fillGrid(q, mine, shownResults, given = null) {
    const first = given ?? await search({ ...q, limit: PAGE });
    if (mine !== shown)
      return;
    grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
    const from = gridPage;
    gridPage = here();
    gridCounts = first.counts;
    gridTotal = first.total;
    if (shownResults)
      results.showResults(q, first.counts, first.total);
    await spots.place(from, gridPage, q.kind, () => mine === shown);
  }
  function keptGrid(fresh) {
    if (fresh || gridPage === "" || gridPage !== here())
      return false;
    grid.collapse();
    spots.back(gridPage).catch(say);
    return true;
  }
  function showSearch(fresh) {
    if (toUnreadable(queryOfURL(location.search).pack))
      return;
    const mine = ++shown;
    message.replaceChildren();
    side.forgetPacks();
    const q = queryOfURL(location.search);
    if (bar.words.value !== q.q)
      bar.words.value = q.q;
    showPackFilter(q);
    results.showMark(q);
    page.replaceChildren(screen, side.element);
    screen.replaceChildren(message, results.tabs, results.panel);
    if (!fresh && gridPage !== "" && gridPage === here())
      results.showResults(q, gridCounts, gridTotal);
    if (keptGrid(fresh))
      return;
    fillGrid(q, mine, true).catch((e) => {
      if (mine === shown)
        say(e);
    });
  }
  async function showPack(key, fresh) {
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
      const q = { q: "", pack: key, kind: kindOfPackSearch(location.search) };
      const kept = !fresh && gridPage !== "" && gridPage === here();
      const [info, all, first] = await Promise.all([same ? null : packInfo(key), listing, kept ? null : search({ ...q, limit: PAGE })]);
      if (mine !== shown)
        return;
      const { counts, total } = first ?? { counts: gridCounts, total: gridTotal };
      const name = info?.name ?? all.find((p) => p.key === key)?.name;
      if (name !== undefined)
        document.title = titled(name);
      if (info === null)
        packPage?.showSearch(counts, total, q.kind);
      else {
        packPage = createPackPage(info, all, { grid: grid.element, follow, counts, total, kind: q.kind });
        screen.replaceChildren(message, packPage.element);
        bag.showVerb();
      }
      if (keptGrid(fresh))
        return;
      await fillGrid(q, mine, false, first);
    } catch (e) {
      if (mine === shown)
        say(e);
    }
  }
  async function showAsset(id) {
    const mine = ++shown;
    showPackFilter({ q: "" });
    if (screen.firstElementChild?.matches("section.asset") !== true) {
      message.replaceChildren();
      page.replaceChildren(screen);
      screen.replaceChildren(message);
    }
    try {
      const [a, p] = await readAsset(id, grid.selectedAsset, (key) => side.packOf(key));
      if (mine !== shown)
        return;
      document.title = assetTitle(a);
      assetPage = renderAssetPage(a, p, { put: (id) => bag.toggle(id), follow, inBag: inBag(a.id), steps: stepper.steps(a.id), store: sessionStorage, thumbs });
      screen.replaceChildren(assetPage.element);
    } catch (e) {
      if (mine !== shown)
        return;
      screen.replaceChildren(message);
      say(e);
    }
  }
  async function showTray() {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    const tray = await loadTray(selectedIDs(sessionStorage), listing);
    if (mine !== shown)
      return;
    screen.replaceChildren(renderTrayPage(tray, { store: sessionStorage, changed: (ids) => bag.show(ids), follow }));
  }
  const countShortlists = () => {
    shortlistCount().then((n) => bar.countShortlists(n)).catch(say);
  };
  async function showShortlists(name) {
    const mine = ++shown;
    message.replaceChildren();
    bar.words.value = "";
    showPackFilter({ q: "" });
    page.replaceChildren(screen);
    screen.replaceChildren(message);
    try {
      const loaded = await loadShortlistScreen(name, { follow, has: bag.has, toggle: bag.toggle, showBag: bag.show, counted: countShortlists });
      if (mine !== shown) {
        loaded.audition?.leave();
        return;
      }
      auditionPage = loaded.audition;
      screen.replaceChildren(loaded.element);
    } catch (e) {
      if (mine === shown)
        say(e);
    }
  }
  function route(fresh) {
    typing.end();
    spots.leave(gridPage, here());
    auditionPage?.leave();
    auditionPage = null;
    assetPage?.leave();
    assetPage = null;
    document.title = routeTitle(location.pathname, location.search, listed, grid.selectedAsset);
    const asset = assetOfPath(location.pathname);
    const pack = keyOfPackPath(location.pathname);
    if (location.pathname === "/shortlists")
      showShortlists(null);
    else if (location.pathname.startsWith("/shortlists/"))
      showShortlists(shortlistName(location.pathname));
    else if (asset !== "")
      showAsset(asset);
    else if (pack !== null)
      showPack(pack, fresh);
    else if (location.pathname === "/export")
      showTray();
    else
      showSearch(fresh);
  }
  function back() {
    if (history.state !== null)
      history.back();
    else
      follow("/");
  }
  listenScreenKeys({ grid, side, bag, stepper, assetPage: () => assetPage, auditionPage: () => auditionPage, find: bar.words, play: (a) => player.play(a), open: openAsset, back });
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));
  document.body.replaceChildren(bar.element, page, player.element);
  bag.show(selectedIDs(sessionStorage));
  route(true);
  countShortlists();
  if (location.pathname === "/")
    bar.words.focus();
  listing.then((p) => {
    listed = p;
    bar.showPacks(p);
    if (location.pathname === "/") {
      const q = queryOfURL(location.search);
      if (!toUnreadable(q.pack))
        showPackFilter(q);
    } else if (keyOfPackPath(location.pathname) !== null || location.pathname.startsWith("/shortlists"))
      showPackFilter({ q: "" });
  }).catch(say);
}
boot();
