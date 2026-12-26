// view/ui/src/api.ts
var KINDS = ["image", "audio", "video", "model", "animation", "font", "other"];
function tagsOfQuery(q) {
  const out = [];
  const seen = new Set;
  const add = (w) => {
    if (w === undefined || w === "" || seen.has(w))
      return;
    seen.add(w);
    out.push(w);
  };
  if (q.tags !== undefined)
    for (const w of q.tags)
      add(w);
  add(q.tag);
  return out;
}

class StaleCursor extends Error {
}
async function search(query) {
  const params = new URLSearchParams({ q: query.q });
  if (query.kind !== undefined)
    params.set("kind", query.kind);
  if (query.pack !== undefined)
    params.set("pack", query.pack);
  for (const tag of tagsOfQuery(query))
    params.append("tag", tag);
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
async function settings() {
  return shortlistRequest("/api/settings");
}
async function putSettings(s) {
  return shortlistRequest("/api/settings", "PUT", s);
}
async function rebuildIndex() {
  return shortlistRequest("/api/cache/rebuild", "POST");
}
async function clearThumbs() {
  return shortlistRequest("/api/cache/thumbs/clear", "POST");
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
var fetchShortlists = async () => (await shortlistRequest("/api/shortlists")).shortlists;
var loadShortlist = async (name) => (await shortlistRequest(shortlistPath(name))).shortlist;
var decideShortlist = async (name, d) => (await shortlistRequest(`${shortlistPath(name)}/decide`, "PUT", d)).shortlist;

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

// view/ui/src/components.ts
var ICONS = ["all", "image", "audio", "video", "font", "model", "animation", "archive", "other", "remove", "open"];
function icon(name) {
  return h("span", { class: `icon icon-${name}`, "aria-hidden": "true" });
}
function kindIcon(kind) {
  return icon(ICONS.includes(kind) ? kind : "other");
}
function pixelIcon(name) {
  return h("span", { class: "pixel-icon", "data-icon": name, "aria-hidden": "true" });
}
function sprite(name) {
  return h("span", { class: `sprite sprite-${name}`, "aria-hidden": "true" });
}
function button(cls, text, run) {
  return h("button", { type: "button", class: `${cls} button frame pressable`, onclick: () => run() }, text);
}
function iconButton(cls, name, face, run) {
  return h("button", { type: "button", class: `${cls} icon-button frame`, "aria-label": name, title: name, onclick: () => run() }, face);
}
function plainClick(e) {
  return e instanceof MouseEvent && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}
function appLink(path, attrs, follow, ...children) {
  return h("a", { ...attrs, href: path, onclick: (e) => {
    if (!plainClick(e))
      return;
    e.preventDefault();
    follow(path);
  } }, ...children);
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
  const make = ([cls, text, value, glyph]) => {
    let timer;
    const look = `${cls} ${glyph === undefined ? "button frame pressable" : "icon-button frame"}`;
    const say = (copied) => {
      if (glyph === undefined)
        button.replaceChildren(copied ? "copied" : text);
      else
        button.setAttribute("class", copied ? `${look} copied` : look);
    };
    const face = glyph === undefined ? text : glyph();
    const button = h("button", { type: "button", class: look, "aria-label": text, title: text, onclick: () => {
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
        say(true);
        timer = setTimeout(() => say(false), COPIED_MS);
        timers.add(timer);
      }, (e) => {
        if (!left)
          failed(`could not copy: ${e instanceof Error ? e.message : String(e)}`);
      });
    } }, face);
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

// view/ui/src/tabs.ts
var RESULTS_ID = "results";
function tabList(label, attr, tabs) {
  return h("div", { class: "tabs", role: "tablist", "aria-label": label }, ...tabs.map((t) => h("button", {
    type: "button",
    role: "tab",
    class: t.on ? "tab frame tab-on" : "tab frame",
    [attr]: t.name,
    "aria-selected": t.on ? "true" : "false",
    "aria-controls": RESULTS_ID,
    onclick: () => t.pick()
  }, ...t.icon === undefined ? [] : [t.icon], h("span", { class: "tab-label" }, t.name), h("span", { class: "tab-count" }, t.count.toLocaleString("en-US")))));
}

// view/ui/src/bar.ts
function queryOfURL(search) {
  const params = new URLSearchParams(search);
  const q = { q: params.get("q") ?? "" };
  const kind = params.get("kind") ?? "";
  const pack = params.get("pack") ?? "";
  const tags = tagsOfQuery({ tags: params.getAll("tag") });
  if (kind !== "")
    q.kind = kind;
  if (pack !== "")
    q.pack = pack;
  if (tags.length > 0)
    q.tags = tags;
  return q;
}
function urlOfQuery(q) {
  const params = new URLSearchParams({ q: q.q });
  if (q.kind !== undefined && q.kind !== "")
    params.set("kind", q.kind);
  if (q.pack !== undefined && q.pack !== "")
    params.set("pack", q.pack);
  for (const tag of tagsOfQuery(q))
    params.append("tag", tag);
  return `/?${params}`;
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
  return q.q.trim() === "" && tagsOfQuery(q).length === 0;
}
function nothingText(q) {
  return `nothing matches “${q}”`;
}
function renderTabs(counts, selected, pick, allCount) {
  const all = allCount ?? KINDS.reduce((n, k) => n + (counts[k] ?? 0), 0);
  const tab = (kind, count, picks) => ({ name: kind, count, on: picks === selected, pick: () => pick(picks), icon: icon(kind) });
  return tabList("kind", "data-kind", [tab("all", all, undefined), ...KINDS.map((k) => tab(k, counts[k] ?? 0, k))]);
}
function sortedTagCounts(tagCounts) {
  if (tagCounts === undefined)
    return [];
  return Object.entries(tagCounts).filter(([, count]) => count > 0).sort(([a, ca], [b, cb]) => cb - ca || a.localeCompare(b));
}
function renderTagStrip(tagCounts, activeTags, toggle) {
  const entries = sortedTagCounts(tagCounts);
  const active = new Set(activeTags);
  const strip = h("div", { class: "tag-strip", role: "group", "aria-label": "tags" }, ...entries.map(([tag, count]) => {
    const on = active.has(tag);
    return h("button", {
      type: "button",
      class: on ? "mark frame tag-chip tag-chip-on" : "mark frame tag-chip",
      "data-tag": tag,
      "aria-pressed": String(on),
      onclick: () => toggle(tag)
    }, h("span", { class: "tag-chip-name" }, tag), h("span", { class: "tag-chip-count" }, numberText(count)));
  }));
  strip.hidden = entries.length === 0;
  return strip;
}
function renderPackToken(name, clear) {
  return h("button", { type: "button", class: "token mark frame", "data-token": "pack", title: `only the pack ${name}`, "aria-label": `remove the pack ${name}`, onclick: () => clear() }, h("span", { class: "token-text" }, name), icon("remove"));
}
function renderTagMark(tag, clear) {
  if (tag === undefined || tag === "")
    return h("span", { class: "tag-filter" });
  return h("span", { class: "tag-filter" }, h("button", {
    type: "button",
    class: "token mark frame tag-mark",
    "data-token": "tag",
    "data-tag": tag,
    title: `only assets tagged ${tag}`,
    "aria-label": `remove the tag ${tag}`,
    onclick: () => clear()
  }, h("span", { class: "token-text" }, tag), icon("remove")));
}

// view/ui/src/dropdown.ts
var sequence = 0;
var closeCurrent = null;
function dropdown(config) {
  const id = `dropdown-${++sequence}`;
  const text = h("span", { class: "dropdown-value" });
  const trigger = h("button", { type: "button", class: `field frame select-field dropdown-trigger ${config.className ?? ""}`.trim(), "aria-label": config.label, "aria-haspopup": "listbox", "aria-expanded": "false", "aria-controls": id }, text, h("span", { class: "field-arrow", "aria-hidden": "true" }, "▾"));
  let options = config.options.slice();
  let value = config.value ?? options[0]?.value ?? "";
  let menu = null;
  let observer = null;
  let active = 0;
  let pointerInside = false;
  function update() {
    trigger.value = value;
    text.replaceChildren(options.find((item) => item.value === value)?.label ?? "");
  }
  function close(focus = false) {
    if (!menu)
      return;
    document.removeEventListener("focusout", focusout, true);
    menu.remove();
    menu = null;
    observer?.disconnect();
    observer = null;
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("pointerup", pointerEnd, true);
    document.removeEventListener("pointercancel", pointerEnd, true);
    pointerInside = false;
    document.removeEventListener("scroll", scroll, true);
    document.removeEventListener("keydown", escape);
    window.removeEventListener("resize", resized);
    trigger.setAttribute("aria-expanded", "false");
    if (closeCurrent === closeOther)
      closeCurrent = null;
    if (focus && trigger.isConnected)
      trigger.focus();
  }
  function closeOther() {
    close();
  }
  function outside(e) {
    pointerInside = trigger.contains(e.target) || !!menu?.contains(e.target);
    if (!pointerInside)
      close();
  }
  function pointerEnd() {
    pointerInside = false;
  }
  function mousedown(e) {
    if (menu)
      e.preventDefault();
  }
  function scroll(e) {
    if (!menu?.contains(e.target))
      close();
  }
  function resized() {
    close();
  }
  function focusout(e) {
    const next = e.relatedTarget;
    if (!next && pointerInside)
      return;
    if (!next || !trigger.contains(next) && !menu?.contains(next))
      close();
  }
  function escape(e) {
    if (e.key === "Escape" && menu) {
      e.preventDefault();
      close(true);
    }
  }
  function select(index) {
    const item = options[index];
    if (!item)
      return;
    const changed = value !== item.value;
    value = item.value;
    update();
    close(true);
    if (changed)
      config.onChange?.(value);
  }
  function focusOption(index) {
    if (!menu || options.length === 0)
      return;
    active = Math.max(0, Math.min(index, options.length - 1));
    menu.children[active]?.focus();
  }
  function keys(e) {
    if (e.key === "Tab") {
      close(true);
      return;
    }
    if (e.key === "Escape") {
      if (menu) {
        e.preventDefault();
        close(true);
      }
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const wasOpen = menu !== null;
      if (!wasOpen)
        open();
      if (!menu)
        return;
      if (e.key === "Home")
        focusOption(0);
      else if (e.key === "End")
        focusOption(options.length - 1);
      else if (!wasOpen)
        focusOption(active);
      else
        focusOption(active + (e.key === "ArrowDown" ? 1 : -1));
    } else if (menu && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      select(active);
    }
  }
  function open() {
    if (trigger.disabled || menu)
      return;
    closeCurrent?.();
    menu = h("div", { id, class: "frame dropdown-menu", role: "listbox", "aria-label": config.label });
    active = Math.max(0, options.findIndex((item) => item.value === value));
    options.forEach((item, index) => {
      const option = h("button", { type: "button", class: "dropdown-option", role: "option", "aria-selected": String(item.value === value), "data-value": item.value }, item.label);
      option.addEventListener("click", () => select(index));
      option.addEventListener("focus", () => {
        active = index;
      });
      menu.append(option);
    });
    menu.addEventListener("keydown", keys);
    menu.addEventListener("mousedown", mousedown);
    document.body.append(menu);
    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 120), window.innerWidth - margin * 2);
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin))}px`;
    const below = window.innerHeight - rect.bottom - margin;
    const above = rect.top - margin;
    const desired = Math.min(menu.scrollHeight, 280);
    const upward = below < desired && above > below;
    const available = Math.max(0, upward ? above : below);
    menu.style.maxHeight = `${Math.min(280, available)}px`;
    if (upward)
      menu.style.bottom = `${window.innerHeight - rect.top}px`;
    else
      menu.style.top = `${rect.bottom}px`;
    trigger.setAttribute("aria-expanded", "true");
    closeCurrent = closeOther;
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("pointerup", pointerEnd, true);
    document.addEventListener("pointercancel", pointerEnd, true);
    document.addEventListener("scroll", scroll, true);
    document.addEventListener("keydown", escape);
    document.addEventListener("focusout", focusout, true);
    window.addEventListener("resize", resized);
    observer = new MutationObserver(() => {
      if (!trigger.isConnected)
        close();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    focusOption(active);
  }
  trigger.addEventListener("click", () => {
    if (menu)
      close();
    else
      open();
  });
  trigger.addEventListener("keydown", keys);
  trigger.addEventListener("mousedown", mousedown);
  update();
  return {
    element: trigger,
    get value() {
      return value;
    },
    set value(next) {
      value = next;
      update();
    },
    setOptions(next, selectedValue) {
      close();
      options = next.slice();
      value = selectedValue;
      update();
    }
  };
}

// view/ui/src/viewer_controls.ts
function playButton(run) {
  const element = iconButton("play", "play", pixelIcon("play"), run);
  return {
    element,
    show(playing) {
      const name = playing ? "pause" : "play";
      if (element.getAttribute("aria-label") === name)
        return;
      element.setAttribute("aria-label", name);
      element.title = name;
      element.replaceChildren(pixelIcon(name));
    }
  };
}
function loopButton(on, turned) {
  const element = iconButton("loop", "loop", pixelIcon("loop"), () => {
    on = !on;
    element.setAttribute("aria-pressed", String(on));
    turned(on);
  });
  element.setAttribute("aria-pressed", String(on));
  return element;
}

// view/ui/src/model_viewer.ts
var BUNDLE = "/static/viewer3d.js";
var loadBundle = async () => await import(BUNDLE);
function standIn(stage, src) {
  const poster = h("img", { class: "model-poster", alt: "", hidden: "" });
  poster.addEventListener("load", () => poster.removeAttribute("hidden"));
  poster.addEventListener("error", () => poster.remove());
  poster.setAttribute("src", src);
  const word = h("span", { class: "model-loading mark frame", role: "status" }, "loading");
  stage.setAttribute("aria-busy", "true");
  stage.append(poster, word);
  return () => {
    poster.remove();
    word.remove();
    stage.removeAttribute("aria-busy");
  };
}
function modelFormat(path) {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return ext === "glb" || ext === "fbx" || ext === "obj" ? ext : null;
}
function fillControls(place, scene) {
  const play = playButton(() => {
    scene.toggle();
    play.show(scene.playing);
  });
  place.append(play.element, loopButton(true, (on) => scene.loop(on)));
  if (scene.clips.length > 1) {
    const select = dropdown({ label: "clip", className: "clip-select", options: scene.clips.map((name, i) => ({ value: String(i), label: name })), onChange: (value) => {
      scene.select(Number(value));
      play.show(scene.playing);
    } });
    place.append(select.element);
  }
  play.show(scene.playing);
  return play;
}
function modelViewer(a, format, raw, hooks, load = loadBundle) {
  const stage = h("div", { class: "stage" });
  const thumb = `/thumb/${encodeURIComponent(a.id)}`;
  const loaded = standIn(stage, thumb);
  const controls = h("div", { class: "viewer-controls" });
  const left = new AbortController;
  let scene = null;
  const report = (what, e) => {
    if (left.signal.aborted)
      return;
    loaded();
    hooks.failed?.(`the model ${a.path} did not ${what}: ${e instanceof Error ? e.message : String(e)}`);
  };
  const broke = (e) => {
    scene = null;
    controls.replaceChildren();
    report("render", e);
  };
  const uncached = async () => {
    const res = await fetch(thumb, { method: "HEAD", signal: left.signal });
    return res.status === 404;
  };
  const keep = (png) => void hooks.thumbs?.keep(a.id, png).catch(() => {
    return;
  });
  const open = async () => {
    const missing = hooks.thumbs !== undefined && await uncached().catch(() => false);
    const bundle = await load();
    const res = await fetch(raw, { signal: left.signal });
    if (!res.ok)
      throw new Error(`${res.status} ${res.statusText}`);
    let play = null;
    const opened = await bundle.openScene(stage, await res.arrayBuffer(), format, left.signal, () => play?.show(false), broke, missing ? keep : undefined);
    if (left.signal.aborted)
      return opened.dispose();
    scene = opened;
    loaded();
    if (opened.clips.length === 0)
      return;
    play = fillControls(controls, opened);
    hooks.clipped?.(opened.clips.length);
  };
  open().catch((e) => report("load", e));
  return {
    element: h("div", { class: "viewer frame model" }, stage),
    controls,
    leave: () => {
      left.abort();
      loaded();
      scene?.dispose();
      scene = null;
    }
  };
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

// view/ui/src/waveform.ts
var RATE = 8000;
var DECODE_MAX = 48 * 1024 * 1024;
var PEAKS = 1024;
var BAR = 4;
var GAP = 2;

class SoundRefused extends Error {
}
async function refusal(res) {
  const body = await res.json().catch(() => null);
  return body?.error ?? `${res.status} ${res.statusText}`;
}
var tooLarge = (size) => size > DECODE_MAX;
async function askRefusal(url, signal) {
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok)
    throw new SoundRefused(await refusal(res));
  await res.body?.cancel();
}
async function loadPeaks(raw, size, signal) {
  if (tooLarge(size))
    return null;
  const res = await fetch(raw, { signal, cache: "no-store" });
  if (!res.ok)
    throw new SoundRefused(await refusal(res));
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await res.arrayBuffer());
  return peaksOf(sound.getChannelData(0), PEAKS);
}
function peaksOf(samples, count) {
  const peaks = new Array(count).fill(0);
  for (let i = 0;i < samples.length; i++) {
    const part = Math.floor(i * count / samples.length);
    peaks[part] = Math.max(peaks[part], Math.abs(samples[i]));
  }
  const top = peaks.reduce((a, b) => Math.max(a, b), 0);
  return top === 0 ? peaks : peaks.map((p) => p / top);
}
function barsPath(peaks, width, height) {
  const bars = Math.max(1, Math.floor((width + GAP) / (BAR + GAP)));
  let d = "";
  for (let i = 0;i < bars; i++) {
    const from = Math.floor(i * peaks.length / bars);
    const to = Math.max(from + 1, Math.floor((i + 1) * peaks.length / bars));
    const peak = peaks.slice(from, to).reduce((a, b) => Math.max(a, b), 0);
    const tall = Math.max(BAR, Math.round(peak * height / (2 * BAR)) * 2 * BAR);
    d += `M${i * (BAR + GAP)} ${Math.round((height - tall) / 2)}h${BAR}v${tall}h-${BAR}z`;
  }
  return `path("${d}")`;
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
  const img = modelImage(a, () => {
    const text = extension();
    img.replaceWith(text);
    makeModelThumb(a, format, text, thumbs);
  });
  return img;
}
function modelImage(a, onerror) {
  const img = h("img", { src: `/thumb/${a.id}`, alt: "", draggable: "false", onerror });
  img.style.imageRendering = "auto";
  return img;
}
function makeModelThumb(a, format, text, thumbs) {
  thumbs?.make(a, format, text).then((made) => {
    if (!made || !text.isConnected)
      return;
    const drawn = modelImage(a, () => drawn.replaceWith(document.createTextNode(extensionText(baseName(a.path), a.kind))));
    text.parentNode?.replaceChild(drawn, text);
  });
}
function fillModelThumb(tile, a, thumbs) {
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  const face = tile.childNodes[0];
  const text = face?.childNodes[0];
  if (format !== null && text?.nodeType === 3)
    makeModelThumb(a, format, text, thumbs);
}
var WAVE_WIDTH = 112;
var WAVE_HEIGHT = 64;
function fillWave(tile, a, waves) {
  if (a.kind !== "audio" || waves === undefined)
    return;
  const slot = tile.childNodes[0]?.childNodes[0];
  if (slot === undefined || slot.childNodes[0].getAttribute("class") === "wave-bars")
    return;
  waves.want(a, slot, (peaks) => {
    const bars = h("div", { class: "wave-bars" });
    bars.style.clipPath = barsPath(peaks, WAVE_WIDTH, WAVE_HEIGHT);
    slot.replaceChildren(bars);
  });
}
function fillFont(tile, a, fonts) {
  if (a.kind !== "font" || fonts === undefined)
    return;
  const face = tile.childNodes[0]?.childNodes[0];
  if (face === undefined)
    return;
  fonts.want(a, face, (error) => {
    if (error === undefined)
      face.style.fontFamily = `"burk-${a.id}", sans-serif`;
  });
}
function faceOf(a, name, thumbs) {
  switch (a.kind) {
    case "image":
      return [thumbOf(a, name, SPRITE_BOX)];
    case "audio":
      return [h("div", { class: "tile-wave" }, icon("audio")), h("span", { class: "face-text" }, a.duration_ms === undefined ? extensionText(name, a.kind) : durationText(a.duration_ms))];
    case "video":
      return [icon("video"), h("span", { class: "face-text" }, extensionText(name, a.kind))];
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
  const mark = sprite("bag");
  mark.setAttribute("class", "sprite sprite-bag bag-mark");
  return mark;
}
function renderTile(a, index, inBag = false, thumbs, waves, fonts) {
  const name = baseName(a.path);
  const el = h("a", { class: "tile", href: `/a/${encodeURIComponent(a.id)}`, tabindex: "-1", "data-id": a.id, "data-index": String(index), "data-kind": a.kind, title: a.path }, h("div", { class: "face frame" }, ...faceOf(a, name, thumbs)), h("div", { class: "name" }, name));
  if (inBag)
    markTile(el, false, true);
  fillWave(el, a, waves);
  fillFont(el, a, fonts);
  return el;
}
function bagFace(a) {
  if (a.kind === "image")
    return thumbOf(a, baseName(a.path), 32);
  if (a.kind === "font")
    return h("span", { class: "bag-font" }, "Aa");
  return kindIcon(a.kind);
}
// view/ui/src/trim_default.ts
var DEFAULT_TRIM_DB = -40;
function trimThreshold(db, changed) {
  return dropdown({
    label: "silence threshold",
    className: "trim-threshold",
    value: String(db),
    options: [-50, -40, -36, -30].map((n) => ({ value: String(n), label: `${n} dB` })),
    onChange: (value) => changed(Number(value))
  });
}
function trimGroup(toggle, threshold) {
  return h("div", { class: "trim-group" }, toggle, threshold.element);
}
function createTrimDefault() {
  let value = false;
  let threshold = DEFAULT_TRIM_DB;
  const watchers = new Set;
  return {
    on: () => value,
    db: () => threshold,
    set(on, db = threshold) {
      if (on === value && db === threshold)
        return;
      value = on;
      threshold = db;
      for (const changed of watchers)
        changed(on, db);
    },
    watch(changed) {
      watchers.add(changed);
      return () => void watchers.delete(changed);
    }
  };
}

// view/ui/src/audio_viewer.ts
function clockText(seconds) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function audioViewer(a, raw, hooks) {
  let trimmed = hooks.trim?.on() ?? false;
  let db = hooks.trim?.db() ?? DEFAULT_TRIM_DB;
  const source = () => trimmed ? `${raw}?trim=1&db=${db}` : raw;
  const audio = h("audio", { src: source(), preload: "metadata" });
  let loading = new AbortController;
  const wave = h("div", { class: "wave" });
  const played = h("div", { class: "played" });
  const progress = h("div", { class: "progress", role: "slider", "aria-label": "seek", "aria-valuemin": "0", "aria-valuenow": "0" }, wave, played);
  const indexed = () => trimmed ? 0 : (a.duration_ms ?? 0) / 1000;
  const length = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : indexed();
  const time = h("span", { class: "time" });
  const play = playButton(() => {
    if (audio.paused)
      audio.play().catch((e) => {
        if (!(e instanceof DOMException && e.name === "AbortError"))
          hooks.failed?.(`the sound did not play: ${e instanceof Error ? e.message : String(e)}`);
      });
    else
      audio.pause();
    play.show(!audio.paused);
  });
  const say = (at, total) => time.replaceChildren(`${clockText(at)} / ${clockText(total > 0 ? Math.max(1, Math.round(total)) : 0)}`);
  const draw = () => {
    const total = length();
    const share = total > 0 ? Math.min(1, audio.currentTime / total) : 0;
    play.show(!audio.paused);
    played.style.width = `${share * 100}%`;
    wave.style.setProperty("--played", `${share * 100}%`);
    progress.setAttribute("aria-valuemax", String(Math.round(total)));
    progress.setAttribute("aria-valuenow", String(Math.round(audio.currentTime)));
    progress.setAttribute("aria-valuetext", clockText(audio.currentTime));
    say(audio.currentTime, total);
  };
  const root = h("div", { class: "viewer frame audio" }, progress, audio);
  let frame = null;
  const stop = () => {
    if (frame !== null)
      cancelAnimationFrame(frame);
    frame = null;
  };
  const tick = () => {
    frame = null;
    if (!root.isConnected || audio.paused || audio.ended)
      return;
    draw();
    frame = requestAnimationFrame(tick);
  };
  audio.addEventListener("play", () => {
    if (frame === null && !audio.paused && !audio.ended)
      frame = requestAnimationFrame(tick);
  });
  for (const type of ["pause", "ended", "emptied"])
    audio.addEventListener(type, stop);
  say(0, indexed());
  for (const type of ["loadedmetadata", "play", "pause", "timeupdate", "seeking", "seeked", "ended", "emptied"])
    audio.addEventListener(type, draw);
  const seek = (e) => {
    const box = progress.getBoundingClientRect();
    if (box.width > 0)
      audio.currentTime = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * length();
  };
  progress.addEventListener("pointerdown", (e) => {
    if (e.button !== 0)
      return;
    e.preventDefault();
    progress.setPointerCapture(e.pointerId);
    seek(e);
  });
  progress.addEventListener("pointermove", (e) => {
    if (progress.hasPointerCapture(e.pointerId))
      seek(e);
  });
  const refused = (signal) => (e) => {
    if (!signal.aborted && trimmed && e instanceof SoundRefused)
      hooks.failed?.(e.message);
  };
  audio.addEventListener("error", () => {
    const { signal } = loading;
    if (trimmed && tooLarge(a.size))
      askRefusal(source(), signal).catch(refused(signal));
  });
  let observer = null;
  const shape = () => {
    const { signal } = loading;
    const whole = !trimmed;
    const cut = (peaks) => {
      observer = new ResizeObserver(() => {
        if (!signal.aborted)
          wave.style.clipPath = barsPath(peaks, wave.clientWidth, wave.clientHeight);
      });
      observer.observe(wave);
    };
    const known = whole ? hooks.waves?.peaks(a.id) : undefined;
    if (known !== undefined)
      return cut(known);
    loadPeaks(source(), a.size, signal).then((peaks) => {
      if (peaks === null || signal.aborted)
        return;
      if (whole)
        hooks.waves?.keep(a.id, peaks);
      cut(peaks);
    }).catch(refused(signal));
  };
  const drop = () => {
    loading.abort();
    observer?.disconnect();
    observer = null;
  };
  shape();
  const trim = iconButton("trim", "trim silence", pixelIcon("trim"), () => use(!trimmed));
  trim.setAttribute("aria-pressed", String(trimmed));
  const threshold = trimThreshold(db, (next) => use(trimmed, next));
  const use = (on, next = db) => {
    const previous = source();
    trimmed = on;
    db = next;
    threshold.value = String(db);
    trim.setAttribute("aria-pressed", String(on));
    if (previous === source())
      return;
    drop();
    stop();
    audio.pause();
    audio.setAttribute("src", source());
    audio.currentTime = 0;
    wave.style.clipPath = "";
    draw();
    loading = new AbortController;
    shape();
  };
  const unwatch = hooks.trim?.watch(use);
  return {
    element: root,
    controls: h("div", { class: "viewer-controls audio-controls" }, play.element, loopButton(false, (on) => audio.loop = on), trimGroup(trim, threshold), time),
    leave() {
      unwatch?.();
      drop();
      stop();
      audio.pause();
    }
  };
}

// view/ui/src/video_viewer.ts
function videoViewer(a, raw, hooks) {
  const video = h("video", { src: raw, preload: "metadata", playsinline: "" });
  const element = h("div", { class: "viewer frame video" }, video);
  const time = h("span", { class: "time" });
  let left = false;
  const play = playButton(() => {
    if (video.paused) {
      video.play().catch((e) => {
        if (!left && !(e instanceof DOMException && e.name === "AbortError")) {
          hooks.failed?.(`the video ${a.path} did not play: ${e instanceof Error ? e.message : String(e)}`);
        }
      });
    } else
      video.pause();
    draw();
  });
  const draw = () => {
    play.show(!video.paused && !video.ended);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    time.replaceChildren(`${clockText(video.currentTime)} / ${clockText(duration)}`);
  };
  draw();
  for (const type of ["loadedmetadata", "durationchange", "timeupdate", "play", "pause", "ended"]) {
    video.addEventListener(type, draw);
  }
  video.addEventListener("error", () => {
    if (!left)
      hooks.failed?.(`the video ${a.path} did not load`);
  });
  return {
    element,
    controls: h("div", { class: "viewer-controls" }, play.element, loopButton(false, (on) => {
      video.loop = on;
    }), time),
    leave() {
      left = true;
      video.pause();
    }
  };
}

// view/ui/src/font_queue.ts
var AT_ONCE = 2;
var CAPACITY = 128;
var FONT_MAX = 32 * 1024 * 1024;
function createFontQueue(capacity = CAPACITY) {
  const kept = new Map;
  const pins = new Map;
  const failed = new Map;
  const jobs = new Map;
  const waiting = [];
  let running = 0;
  function evict() {
    while (kept.size > capacity) {
      const id = [...kept.keys()].find((key) => !pins.has(key));
      if (id === undefined)
        return;
      document.fonts.delete(kept.get(id));
      kept.delete(id);
    }
  }
  function pin(id) {
    pins.set(id, (pins.get(id) ?? 0) + 1);
    let released = false;
    return () => {
      if (released)
        return;
      released = true;
      const count = pins.get(id) - 1;
      if (count === 0)
        pins.delete(id);
      else
        pins.set(id, count);
      evict();
    };
  }
  function want(asset, place, done, viewer = false) {
    const face = kept.get(asset.id);
    if (face !== undefined) {
      kept.delete(asset.id);
      kept.set(asset.id, face);
      done();
      return;
    }
    if (!viewer && failed.has(asset.id))
      return done(failed.get(asset.id));
    if (!viewer && asset.size > FONT_MAX) {
      const error = new Error("font exceeds 32 MiB");
      failed.set(asset.id, error);
      done(error);
      return;
    }
    let job = jobs.get(asset.id);
    if (job === undefined) {
      job = { asset, places: new Map, tile: false };
      jobs.set(asset.id, job);
      waiting.push(job);
    }
    job.tile ||= !viewer;
    job.places.set(place, done);
    queueMicrotask(next);
  }
  function next() {
    while (running < AT_ONCE) {
      const job = waiting.shift();
      if (job === undefined)
        return;
      const id = job.asset.id;
      if (![...job.places.keys()].some((place) => place.isConnected)) {
        jobs.delete(id);
        continue;
      }
      running++;
      const face = new FontFace(`burk-${id}`, `url(/raw/${encodeURIComponent(id)})`);
      face.load().then(() => {
        document.fonts.add(face);
        failed.delete(id);
        kept.set(id, face);
        evict();
        for (const [place, done] of job.places)
          if (place.isConnected)
            done();
      }, (error) => {
        if (job.tile)
          failed.set(id, error);
        for (const [place, done] of job.places)
          if (place.isConnected)
            done(error);
      }).finally(() => {
        jobs.delete(id);
        running--;
        next();
      });
    }
  }
  return { want, pin };
}

// view/ui/src/viewer.ts
var SAMPLE = "Aa Bb Cc";
var FONT_LINES = ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789"];
function viewerOf(a, hooks) {
  const raw = `/raw/${encodeURIComponent(a.id)}`;
  switch (a.kind) {
    case "image":
      return imageViewer(a, raw, hooks);
    case "audio":
      return audioViewer(a, raw, hooks);
    case "video":
      return videoViewer(a, raw, hooks);
    case "font":
      return fontViewer(a, hooks);
  }
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  return format === null ? noViewer(a) : modelViewer(a, format, raw, hooks);
}
function previewed(a) {
  return ["image", "audio", "video", "font"].includes(a.kind) || a.kind === "model" && modelFormat(a.path) !== null;
}
function noViewer(a) {
  return {
    element: h("div", { class: "viewer frame none" }, icon("other"), h("p", { class: "ext no-preview" }, extensionText(baseName(a.path), a.kind))),
    controls: null,
    leave: () => {
      return;
    }
  };
}
function imageViewer(a, raw, hooks) {
  const img = h("img", { src: raw, alt: a.path });
  const viewer = h("div", { class: "viewer frame image" }, img);
  const scale = h("span", { class: "scale" });
  const fit = () => {
    const k = imageScale(img.naturalWidth, img.naturalHeight, viewer.clientWidth, viewer.clientHeight);
    img.style.width = `${img.naturalWidth * k}px`;
    img.style.height = `${img.naturalHeight * k}px`;
    scale.replaceChildren(scaleText(k));
  };
  let observer = null;
  let left = false;
  img.addEventListener("error", () => {
    if (!left)
      hooks.failed?.(`the image ${a.path} did not load`);
  });
  img.addEventListener("load", () => {
    fit();
    observer = new ResizeObserver(fit);
    observer.observe(viewer);
  }, { once: true });
  return { element: viewer, controls: h("div", { class: "viewer-controls" }, scale), leave: () => {
    left = true;
    observer?.disconnect();
  } };
}
function fontViewer(a, hooks) {
  const family = `burk-${a.id}`;
  const line = (text) => {
    const el = h("p", { class: "font-sample" }, text);
    el.style.fontFamily = `"${family}", sans-serif`;
    return el;
  };
  const sample = line(SAMPLE);
  const input = h("input", {
    type: "text",
    class: "sample-input",
    "aria-label": "sample text",
    value: SAMPLE,
    oninput: () => sample.replaceChildren(input.value)
  });
  const element = h("div", { class: "viewer frame font" });
  let left = false;
  const fonts = hooks.fonts ?? createFontQueue();
  const unpin = fonts.pin(a.id);
  fonts.want(a, element, (error) => {
    if (left)
      return;
    if (error !== undefined) {
      hooks.failed?.(`the font did not load: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    element.replaceChildren(sample, ...FONT_LINES.map(line));
  }, true);
  return {
    element,
    controls: h("div", { class: "viewer-controls" }, h("span", { class: "field frame" }, input)),
    leave: () => {
      left = true;
      unpin();
    }
  };
}

// view/ui/src/detail.ts
function shapeText(a) {
  if (a.width !== undefined && a.height !== undefined)
    return `${a.width} × ${a.height}`;
  if (a.duration_ms !== undefined)
    return durationText(a.duration_ms);
  return extensionText(baseName(a.path), a.kind).replace(/^\./, "");
}
function licenceText(l) {
  if (l === null)
    return "unconfirmed";
  if (l.label !== undefined && l.label !== "")
    return l.label;
  if (l.file !== undefined && l.file !== "")
    return baseName(l.file);
  return "no licence file";
}
function licenceLook(l) {
  return l === null ? "unconfirmed" : "confirmed";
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

// view/ui/src/tags.ts
var KIND_SET = new Set(KINDS);
function tagHref(word) {
  if (KIND_SET.has(word))
    return urlOfQuery({ q: "", kind: word });
  return urlOfQuery({ q: "", tags: [word] });
}
function renderTags(words, opts) {
  const input = h("input", { type: "text", class: "tag-input", "aria-label": "new tags" });
  const typed = h("span", { class: "field frame tag-field" }, input);
  typed.hidden = true;
  const list = h("div", { class: "tag-list" });
  let shown = false;
  const show = (open) => {
    shown = open;
    typed.hidden = !open;
    if (open)
      input.focus();
  };
  const add = iconButton("tag-add", "add tags", h("span", { "aria-hidden": "true" }, "+"), () => show(!shown));
  const edit = (changed, remove) => {
    opts.edit(changed, remove).then((after) => {
      opts.failed("");
      if (!remove) {
        input.value = "";
        show(false);
      }
      draw(after);
    }, (e) => opts.failed(e instanceof Error ? e.message : String(e)));
  };
  const draw = (now) => {
    list.replaceChildren(...now.map(({ word, from, derived }) => {
      const attrs = {
        class: derived ? "tag mark frame tag-derived" : "tag mark frame",
        "data-tag": word
      };
      if (derived) {
        attrs["data-derived"] = "true";
        attrs.title = "derived tag";
      } else if (from !== undefined) {
        attrs.title = `a tag of the pack ${from}`;
      }
      const mark = h("span", attrs, appLink(tagHref(word), { class: "tag-search" }, opts.follow, word));
      if (!derived && from === undefined) {
        mark.append(h("button", { type: "button", class: "tag-remove", "aria-label": `remove ${word}`, onclick: () => edit([word], true) }, icon("remove")));
      }
      return mark;
    }), add);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter")
      return;
    const words = tagWords(input.value);
    if (words.length > 0)
      edit(words, false);
  });
  draw(words);
  return h("div", { class: "tags" }, list, typed);
}

// view/ui/src/tray_plan.ts
function exportRequestOf(game, ids, folder, dryRun, trim, db) {
  return { game, items: ids.map((id) => folder === "" ? { id } : { id, to: folder }), dry_run: dryRun, trim, ...trim && db !== undefined ? { trim_db: db } : {} };
}
function outcomeText(s) {
  return s.outcome === "already there" ? "in game" : s.outcome;
}
function otherMode(s) {
  return s.outcome === "conflict" && s.owner === `${s.pack}!/${s.path}`;
}
function ownerText(s) {
  if (s.outcome !== "conflict")
    return "";
  if (otherMode(s))
    return "different trim mode";
  return s.owner === undefined || s.owner === "" ? "not exported by burk" : `owned by ${s.owner}`;
}
function planCounts(plan) {
  const n = { new: 0, inGame: 0, conflict: 0 };
  for (const s of plan.steps) {
    if (s.outcome === "new")
      n.new++;
    else if (s.outcome === "already there")
      n.inGame++;
    else
      n.conflict++;
  }
  return n;
}
var CONFLICT_LINE = "a conflict stops the export: change the folder, or remove that file.";
var MODE_LINE = "a conflict stops the export: switch strip silence back, or delete that file from the game.";
var CHOOSE_LINE = "choose a game";
function doneText(n, game) {
  return `exported ${numberText(n)} ${n === 1 ? "file" : "files"} into ${game}, listed in assets/burk.json.`;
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
function bagVerb(inBag) {
  return inBag ? "take out" : "put in bag";
}
var FOLDER_KEY = "burk.folder";
var GAME_KEY = "burk.game";
function removeFromSelection(store, id) {
  const ids = selectedIDs(store).filter((held) => held !== id);
  store.setItem(SELECTION_KEY, JSON.stringify(ids));
  return ids;
}
function emptySelection(store) {
  store.setItem(SELECTION_KEY, "[]");
}
function bagFolder(store) {
  return store.getItem(FOLDER_KEY) ?? "";
}
function setBagFolder(store, folder) {
  store.setItem(FOLDER_KEY, folder.trim());
}
function chosenGame(store, games) {
  const game = store.getItem(GAME_KEY) ?? "";
  return games.includes(game) ? game : "";
}
function chooseGame(store, game) {
  store.setItem(GAME_KEY, game);
}

// view/ui/src/inspector.ts
function mark(text, look = "") {
  return h("span", { class: `mark frame ${look}`.trim() }, text);
}
function zone(name, ...children) {
  return h("div", { "data-part": name }, ...children);
}
function tagsOf(a) {
  const owner = (a.tags ?? []).map((word) => ({ word, from: a.pack_tags?.find((p) => p.tag === word)?.pack }));
  const owned = new Set(owner.map((t) => t.word));
  const derived = (a.derived_tags ?? []).filter((word) => !owned.has(word)).map((word) => ({ word, derived: true }));
  return [...owner, ...derived];
}
function createInspector(a, p, opts, expanded) {
  const indexed = a.kind !== "archive";
  const fail = opts.failed;
  const shape = mark(shapeText(a));
  const shapes = previewed(a) ? [shape] : [];
  const hooks = {
    thumbs: opts.thumbs,
    trim: opts.trim,
    waves: opts.waves,
    fonts: opts.fonts,
    failed: fail,
    clipped: (n) => shape.replaceChildren(n === 1 ? "1 clip" : `${n} clips`)
  };
  const identity = zone("identity", h("h2", { title: a.path }, baseName(a.path)), appLink(urlOfQuery({ q: "", pack: a.pack }), { class: "pack-link" }, opts.follow, p?.name ?? a.pack_name ?? a.pack), ...expanded ? [h("p", { "data-part": "path" }, a.path)] : [], h("div", { class: "marks" }, ...shapes, mark(sizeText(a.size)), ...p === null ? [] : [mark(licenceText(p.licence), licenceLook(p.licence))]));
  identity.addEventListener("copy", (event) => {
    const selection = document.getSelection();
    if (selection?.toString().trim() !== baseName(a.path) || event.clipboardData === null)
      return;
    event.clipboardData.setData("text/plain", baseName(a.path));
    event.preventDefault();
  });
  if (indexed) {
    const edit = async (words, remove) => {
      const updated = await putTags(remove ? { id: a.id, words, remove } : { id: a.id, words });
      opts.tagsChanged?.();
      return tagsOf(updated);
    };
    identity.append(renderTags(tagsOf(a), { edit, failed: fail, follow: opts.follow }));
  }
  const put = button("put-in-bag primary", "", () => opts.put(a.id));
  const showBag = () => put.replaceChildren(bagVerb(opts.inBag(a.id)));
  showBag();
  const line = () => exportLine(a, opts.store.getItem(GAME_KEY) ?? "", bagFolder(opts.store));
  const copies = createCopies([["copy", "copy", line, () => pixelIcon("copy")]], fail);
  const { decide } = opts;
  const actions = decide !== undefined ? [button("pick primary", "pick", () => decide(a.id, "pick")), button("reject", "reject", () => decide(a.id, "reject"))] : indexed ? [put, copies.element] : [];
  const viewer = expanded ? null : viewerOf(a, hooks);
  const above = [];
  if (viewer !== null) {
    const expand = iconButton("expand", "expand", pixelIcon("expand"), () => opts.expand(a));
    above.push(zone("preview", viewer.element), zone("toolbar", ...viewer.controls === null ? [] : [viewer.controls, expand]));
  }
  const element = h("section", { class: "chosen", "data-id": a.id }, ...above, identity, zone("actions", ...actions));
  if (!expanded)
    element.addEventListener("expand-asset", () => opts.expand(a));
  return {
    element,
    hooks,
    showBag,
    fail,
    leave() {
      copies.leave();
      viewer?.leave();
    }
  };
}

// view/ui/src/side.ts
function sidebar() {
  return h("aside", { class: "side frame", "data-zone": "sidebar" });
}
function createSide(opts, packInfo) {
  const element = sidebar();
  const packsRead = new Map;
  let shown = null;
  let choosing = 0;
  function show(next) {
    shown?.leave();
    shown = next;
    element.replaceChildren(...next === null ? [] : [next.element]);
  }
  const side = {
    element,
    choose(a, decide) {
      const mine = ++choosing;
      if (a === null)
        return show(null);
      const draw = (full, p) => {
        if (mine === choosing)
          show(createInspector(full, p, { ...opts, decide }, false));
      };
      readAsset(a.id, a, side.packOf).then(([full, p]) => draw(full, p), () => draw(a, null));
    },
    showBag: () => shown?.showBag(),
    packOf(key) {
      let read = packsRead.get(key);
      if (read === undefined) {
        read = packInfo(key).then((p) => p, () => {
          packsRead.delete(key);
          return null;
        });
        packsRead.set(key, read);
      }
      return read;
    },
    forgetPacks: () => packsRead.clear()
  };
  return side;
}

// view/ui/src/asset_page.ts
function renderAssetPage(a, p, opts, collapse) {
  const inspector = createInspector(a, p, opts, true);
  const viewer = viewerOf(a, inspector.hooks);
  const close = iconButton("collapse", "collapse", icon("remove"), collapse);
  const toolbar = h("div", { class: "viewer-toolbar" }, ...viewer.controls === null ? [] : [viewer.controls], close);
  const side = sidebar();
  side.append(inspector.element);
  return {
    element: h("section", { class: "asset", "data-id": a.id }, h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, viewer.element, toolbar), side),
    showBag: inspector.showBag,
    fail: inspector.fail,
    leave() {
      inspector.leave();
      viewer.leave();
    }
  };
}

// view/ui/src/asset_step.ts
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

// view/ui/src/bag.ts
function createBag(shown, store) {
  let held = new Set;
  const bag = {
    has: (id) => held.has(id),
    show(ids) {
      held = new Set(ids);
      shown(ids.length);
    },
    toggle: (id) => bag.show(toggleSelection(store, id))
  };
  return bag;
}

// view/ui/src/bag_review.ts
function createReview(opts) {
  const groups = h("div", { class: "review-groups" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, groups);
  let slots = [];
  let chosen = null;
  let scrolled = 0;
  let here = false;
  let showing = 0;
  let deciding = Promise.resolve();
  const fail = (e) => opts.inspecting.failed(e instanceof Error ? e.message : String(e));
  const isChosen = (list, id) => chosen !== null && chosen.list === list && chosen.id === id;
  function decide(list, id, which) {
    if (!isChosen(list, id))
      return;
    deciding = deciding.then(() => send(list, id, which)).catch(fail);
  }
  const side = createSide(opts.inspecting, opts.packInfo);
  async function send(list, id, which) {
    const now = await decideShortlist(list, { pick: [], reject: [], reset: [], [which]: [id] });
    if (which === "pick")
      opts.changed(addToSelection(opts.store, id));
    for (const s of slots) {
      if (s.list === list)
        s.item = now.items.find((i) => i.id === s.item.id) ?? s.item;
    }
    mark();
  }
  function mark() {
    for (const s of slots) {
      if (s.asset !== undefined)
        markTile(s.tile, isChosen(s.list, s.item.id), opts.inspecting.inBag(s.item.id));
      s.tile.classList.toggle("rejected", s.item.status === "rejected");
    }
  }
  function choose(s) {
    const of = s?.asset === undefined ? null : { list: s.list, id: s.item.id };
    chosen = of;
    mark();
    side.choose(s?.asset ?? null, of === null ? undefined : (id, which) => decide(of.list, id, which));
  }
  function slotOf(list, item, index) {
    if (item.asset === undefined) {
      const gone = h("div", { class: "tile missing", title: `${item.locator} is gone from the index` }, h("div", { class: "face frame" }, icon("other"), h("span", { class: "face-text" }, "missing")), h("div", { class: "name" }, baseName(item.locator)));
      slots.push({ list, item, asset: undefined, tile: gone });
      return gone;
    }
    const { asset } = item;
    const tile = renderTile(asset, index, false, opts.inspecting.thumbs, opts.inspecting.waves, opts.inspecting.fonts);
    tile.removeAttribute("tabindex");
    const slot = { list, item, asset, tile };
    slots.push(slot);
    tile.addEventListener("click", (e) => {
      if (!plainClick(e))
        return;
      e.preventDefault();
      if (!tile.classList.contains("selected"))
        choose(slot);
    });
    tile.addEventListener("dblclick", () => opts.inspecting.expand(asset));
    return tile;
  }
  function draw(lists) {
    slots = [];
    groups.replaceChildren(...lists.map((l) => h("section", { class: "review-group", "data-shortlist": l.name }, h("h2", {}, l.name), ...l.note === undefined || l.note === "" ? [] : [h("p", { class: "note" }, l.note)], h("div", { class: "review-slots" }, ...l.items.map((item, i) => slotOf(l.name, item, i))))));
    if (lists.length === 0)
      groups.append(h("p", { class: "nothing" }, "nothing to review"));
    groups.scrollTop = scrolled;
    choose(slots.find((s) => isChosen(s.list, s.item.id)));
  }
  return {
    panel,
    side: side.element,
    async show(lists) {
      const mine = ++showing;
      here = true;
      side.forgetPacks();
      try {
        const open = await lists;
        let read;
        let settled;
        do {
          settled = deciding;
          await settled;
          read = await Promise.all(open.map((s) => loadShortlist(s.name)));
          if (mine !== showing)
            return;
        } while (settled !== deciding);
        draw(read);
      } catch (e) {
        if (mine === showing)
          fail(e);
      }
    },
    showBag: mark,
    leave() {
      if (!here)
        return;
      here = false;
      showing++;
      scrolled = groups.scrollTop;
      side.choose(null);
    }
  };
}

// view/ui/src/tray_row.ts
function trayRow(item, on) {
  const a = item.asset;
  const target = h("span", { class: "target" });
  const owner = h("span", { class: "owner" }, a === null ? "gone from the index" : "");
  const where = h("span", { class: "tray-where" }, target, owner);
  const outcome = h("span", { class: "outcome mark frame" });
  const name = appLink(`/a/${encodeURIComponent(item.id)}`, { class: "tray-name" }, on.follow, a === null ? item.id : baseName(a.path));
  const slot = h("span", { class: a?.kind === "image" ? "tray-slot frame image" : "tray-slot frame" }, ...a === null ? [] : [bagFace(a)]);
  const remove = iconButton("remove", "remove", document.createTextNode("×"), on.remove);
  const el = h("div", { class: "tray-item frame", "data-id": item.id }, slot, h("span", { class: "tray-text" }, name, where), outcome, remove);
  el.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("a, button") !== null)
      return;
    on.select();
  });
  return {
    el,
    select: (selected) => el.setAttribute("class", selected ? "tray-item frame selected" : "tray-item frame"),
    show(step) {
      const said = step === undefined ? "" : outcomeText(step);
      target.replaceChildren(step?.file ?? "");
      if (a !== null)
        owner.replaceChildren(step === undefined ? "" : ownerText(step));
      where.title = [target.textContent, owner.textContent].filter((t) => t !== "").join(`
`);
      outcome.replaceChildren(said);
      outcome.setAttribute("class", `outcome mark frame ${said.replace(" ", "-")}`.trim());
    }
  };
}

// view/ui/src/bag_selected.ts
var textOf = (e) => e instanceof Error ? e.message : String(e);
async function readItem(id) {
  return { id, asset: await asset(id).catch(() => null) };
}
function createSelected(opts) {
  const { store } = opts;
  const count = h("h2", { class: "count" });
  const list = h("div", { class: "tray-items" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, count, list);
  const picker = dropdown({ label: "game", options: [], onChange: (value) => {
    game = value;
    chooseGame(store, game);
    drawPath();
    plan();
  } });
  const gamePath = h("p", { class: "tray-path" });
  const folder = h("input", { type: "text", "aria-label": "folder", placeholder: "by kind" });
  let trimming = opts.inspecting.trim?.on() ?? false;
  let trimDB = opts.inspecting.trim?.db();
  const strip = button("tray-trim", "strip silence", () => {
    useTrim(!trimming);
  });
  strip.setAttribute("aria-pressed", String(trimming));
  const facts = h("dl", { class: "tray-facts" });
  const message = h("p", { class: "tray-message" });
  const run = button("export-run primary", "export", exportNow);
  const empty = button("empty-bag", "empty bag", () => {
    emptySelection(store);
    rows.clear();
    opts.changed([]);
    drawRows();
    plan();
  });
  const side = sidebar();
  side.append(h("section", { class: "tray" }, h("div", { class: "tray-field" }, h("span", {}, "game"), picker.element), gamePath, h("label", { class: "tray-field" }, h("span", {}, "folder"), h("span", { class: "field frame" }, folder)), strip, facts, message, h("div", { class: "tray-actions" }, run, empty)));
  const rows = new Map;
  let held = null;
  const missingGames = () => held instanceof Error && held.message.includes("no games folder");
  let game = "";
  let selected = "";
  let showing = 0;
  let planning = 0;
  let exporting = false;
  function useTrim(on, db = trimDB) {
    if (on === trimming && db === trimDB)
      return;
    trimming = on;
    trimDB = db;
    strip.setAttribute("aria-pressed", String(on));
    draw(null);
    plan();
  }
  opts.inspecting.trim?.watch(useTrim);
  function say(text, cls = "") {
    message.replaceChildren(text);
    message.setAttribute("class", `tray-message ${cls}`.trim());
  }
  function drawRows() {
    const n = selectedIDs(store).length;
    count.replaceChildren(`${numberText(n)} selected`);
    empty.disabled = n === 0;
    list.replaceChildren(...n === 0 ? [h("p", { class: "nothing" }, "the bag is empty")] : [...rows.values()].map((r) => r.el));
    select(rows.has(selected) ? selected : rows.keys().next().value ?? "");
  }
  function select(id) {
    selected = id;
    for (const [each, row] of rows)
      row.select(each === id);
  }
  function drawGames() {
    const names = held === null || held instanceof Error ? [] : held.games;
    game = chosenGame(store, names);
    picker.setOptions([{ value: "", label: names.length === 0 ? "no game" : "choose a game" }, ...names.map((g) => ({ value: g, label: g }))], game);
    drawPath();
  }
  function drawPath() {
    const at = held === null || held instanceof Error || game === "" ? "" : `${held.folder.replace(/\/+$/, "")}/${game}`;
    gamePath.replaceChildren(at);
    gamePath.title = at;
  }
  function draw(p) {
    const steps = new Map((p?.steps ?? []).map((st) => [st.id, st]));
    for (const [id, row] of rows)
      row.show(steps.get(id));
    const n = p === null ? null : planCounts(p);
    const counted = n === null ? [] : [["new", "new", n.new], ["in game", "in-game", n.inGame], ["conflict", "conflict", n.conflict]];
    facts.replaceChildren(...counted.map(([term, cls, value]) => h("div", { class: value === 0 ? "fact" : `fact ${cls}` }, h("dt", {}, term), h("dd", {}, numberText(value)))));
    run.disabled = exporting || p === null || !canExport(p);
  }
  function plan(note = "", cls = "") {
    if (exporting)
      return;
    const mine = ++planning;
    run.disabled = true;
    const ids = selectedIDs(store);
    if (held === null || held instanceof Error || game === "" || ids.length === 0) {
      draw(null);
      if (note !== "")
        say(note, cls);
      else if (missingGames()) {
        say("");
        run.disabled = ids.length === 0;
      } else if (held instanceof Error) {
        say("");
        opts.inspecting.failed(held.message);
      } else
        say(held !== null && ids.length > 0 ? CHOOSE_LINE : "", "choose");
      return;
    }
    exportPlan(exportRequestOf(game, ids, bagFolder(store), true, trimming, trimDB)).then((p) => {
      if (mine !== planning)
        return;
      draw(p);
      if (planCounts(p).conflict > 0)
        say(p.steps.some(otherMode) ? MODE_LINE : CONFLICT_LINE, "conflict");
      else
        say(note, cls);
    }, (e) => {
      if (mine !== planning)
        return;
      draw(null);
      say("");
      opts.inspecting.failed(textOf(e));
    });
  }
  function exportNow() {
    if (missingGames()) {
      opts.inspecting.failed("no games folder: set one in settings");
      return;
    }
    run.disabled = true;
    exporting = true;
    planning++;
    exportPlan(exportRequestOf(game, selectedIDs(store), bagFolder(store), false, trimming, trimDB)).then((p) => {
      exporting = false;
      plan(doneText(p.steps.filter((st) => st.outcome === "new").length, p.game), "done");
    }, (e) => {
      exporting = false;
      opts.inspecting.failed(textOf(e));
      plan();
    });
  }
  function remove(id) {
    const ids = removeFromSelection(store, id);
    rows.delete(id);
    opts.changed(ids);
    drawRows();
    draw(null);
    plan();
  }
  const sendFolder = () => {
    if (folder.value.trim() === bagFolder(store))
      return;
    setBagFolder(store, folder.value);
    plan();
  };
  folder.addEventListener("change", sendFolder);
  folder.addEventListener("keydown", (e) => {
    if (e.key === "Enter")
      sendFolder();
  });
  run.disabled = true;
  const zones = {
    panel,
    side,
    async show() {
      const mine = ++showing;
      planning++;
      run.disabled = true;
      folder.value = bagFolder(store);
      const ids = selectedIDs(store);
      for (const id of rows.keys())
        if (!ids.includes(id))
          rows.delete(id);
      drawRows();
      const [items, listed] = await Promise.all([
        Promise.all(ids.map(readItem)),
        games().catch((e) => e instanceof Error ? e : new Error(String(e)))
      ]);
      if (mine !== showing)
        return;
      held = listed;
      const still = new Set(selectedIDs(store));
      rows.clear();
      for (const item of items) {
        if (still.has(item.id))
          rows.set(item.id, trayRow(item, { remove: () => remove(item.id), select: () => select(item.id), follow: opts.inspecting.follow }));
      }
      drawRows();
      drawGames();
      plan();
    },
    showBag() {
      const ids = selectedIDs(store);
      if (ids.length !== rows.size || ids.some((id) => !rows.has(id)))
        zones.show();
    }
  };
  return zones;
}

// view/ui/src/search.ts
function tabsSlot(...children) {
  return h("div", { class: "tabs-slot", "data-zone": "tabs" }, ...children);
}
function createSearchPanel(grid, go) {
  const count = h("h2", { class: "count" });
  const head = h("div", { class: "panel-head" }, count);
  const tabs = tabsSlot();
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" });
  let shown = { q: "" };
  function toggleTag(q, tag) {
    const active = tagsOfQuery(q);
    const next = active.includes(tag) ? active.filter((t) => t !== tag) : [...active, tag];
    go({ ...q, tag: undefined, tags: next.length > 0 ? next : undefined });
  }
  function drawChrome(q, counts, tagCounts, total, allCount) {
    shown = q;
    const all = allCount ?? (q.kind === undefined ? total : undefined);
    tabs.replaceChildren(renderTabs(counts, q.kind, (kind) => go({ ...q, kind }), all));
    count.replaceChildren(headingText(q, total));
    head.replaceChildren(count, renderTagStrip(tagCounts, tagsOfQuery(q), (tag) => toggleTag(q, tag)));
  }
  return {
    tabs,
    panel,
    counted(total) {
      count.replaceChildren(headingText(shown, total));
    },
    showCounts(q, counts, tagCounts, total, allCount) {
      drawChrome(q, counts, tagCounts, total, allCount);
    },
    showResults(q, counts, tagCounts, total, allCount) {
      drawChrome(q, counts, tagCounts, total, allCount);
      const tags = tagsOfQuery(q);
      const nothing = everyAsset(q) ? "no assets" : nothingText(q.q.trim() || tags.join(" "));
      panel.replaceChildren(head, total === 0 ? h("p", { class: "nothing" }, nothing) : grid);
    }
  };
}

// view/ui/src/bag_view.ts
function bagTabOf(pathname) {
  if (pathname === "/shortlists")
    return "to review";
  return pathname === "/bag" || pathname === "/export" ? "selected" : null;
}
function createBagView(opts) {
  const tabs = tabsSlot();
  const selected = createSelected(opts);
  const review = createReview(opts);
  let shown = "selected";
  let here = false;
  let toReview = 0;
  let counting = 0;
  function drawTabs() {
    const { follow } = opts.inspecting;
    tabs.replaceChildren(tabList("bag", "data-tab", [
      { name: "selected", count: selectedIDs(opts.store).length, on: shown === "selected", pick: () => follow("/bag"), icon: icon("all") },
      { name: "to review", count: toReview, on: shown === "to review", pick: () => follow("/shortlists"), icon: icon("other") }
    ]));
  }
  return {
    tabs,
    show(tab) {
      shown = tab;
      here = true;
      drawTabs();
      const mine = ++counting;
      const lists = fetchShortlists();
      lists.then((all) => {
        if (mine !== counting)
          return;
        toReview = all.reduce((n, s) => n + s.picked + s.rejected + s.pending, 0);
        drawTabs();
      }, () => {
        return;
      });
      if (tab === "selected") {
        selected.show();
        return selected;
      }
      review.show(lists);
      return review;
    },
    showBag() {
      drawTabs();
      if (here && shown === "selected")
        selected.showBag();
      review.showBag();
    },
    leave() {
      here = false;
      review.leave();
    }
  };
}

// view/ui/src/packs_query.ts
var PACK_TABS = ["all", "unconfirmed", "unreadable"];
function queryOfPacks(search) {
  const params = new URLSearchParams(search);
  return { tab: PACK_TABS.find((t) => t === params.get("tab")) ?? "all", q: params.get("q") ?? "" };
}
function packsPath(q) {
  const params = new URLSearchParams;
  if (q.tab !== "all")
    params.set("tab", q.tab);
  if (q.q !== "")
    params.set("q", q.q);
  const query = params.toString();
  return query === "" ? "/packs" : `/packs?${query}`;
}
function inTab(p, tab) {
  if (tab === "all")
    return true;
  return tab === "unreadable" ? p.error !== undefined : p.error === undefined && p.licence === null;
}
function named(packs, words) {
  const all = words.toLowerCase().split(/\s+/).filter((w) => w !== "");
  return packs.filter((p) => all.every((w) => p.name.toLowerCase().includes(w)));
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
    const path = opts.path?.(pathname, search, words) ?? urlOfQuery(typedQuery(pathname, search, words));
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
  el.addEventListener("click", (e) => {
    if (modified(e))
      return;
    e.preventDefault();
    mouse.select(index);
  });
  el.addEventListener("dblclick", (e) => {
    if (modified(e))
      return;
    mouse.select(index);
    mouse.open(index);
  });
}

// view/ui/src/grid_pick.ts
function createPicking(opts) {
  let selected = -1;
  let picks = 0;
  const valid = (index) => index >= 0 && index < opts.hits().length;
  const tell = () => opts.chosen?.(selected < 0 ? null : opts.hits()[selected]);
  return {
    get selected() {
      return selected;
    },
    get picks() {
      return picks;
    },
    select(index) {
      picks++;
      const before = selected;
      selected = valid(index) ? index : -1;
      opts.marked();
      if (selected !== before)
        tell();
    },
    drop() {
      const before = selected;
      selected = -1;
      if (before >= 0)
        tell();
    },
    restarted() {
      if (!valid(selected))
        selected = -1;
      opts.marked();
      tell();
    }
  };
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
  const picking = createPicking({ hits: () => hits, marked: markAll, chosen: opts.chosen });
  function markAll() {
    for (const [i, el] of drawn)
      markTile(el, i === picking.selected, inBag(hits[i].id));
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
      const kept = drawn.get(i);
      if (kept !== undefined) {
        fillWave(kept, hits[i], opts.waves);
        fillFont(kept, hits[i], opts.fonts);
        fillModelThumb(kept, hits[i], opts.thumbs);
        continue;
      }
      const el = renderTile(hits[i], i, inBag(hits[i].id), opts.thumbs, opts.waves, opts.fonts);
      const at = tileAt(i, cols, tiles);
      el.style.left = `${at.x}px`;
      el.style.top = `${at.y}px`;
      listenTile(el, i, { select: picking.select, open: (index) => opts.open(hits[index]) });
      markTile(el, i === picking.selected, inBag(hits[i].id));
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
    markBag: markAll,
    key(key) {
      const selected = picking.selected;
      if (key === "Enter") {
        if (selected < 0)
          return false;
        opts.open(hits[selected]);
        return true;
      }
      if (!ARROWS.has(key) || hits.length === 0)
        return false;
      picking.select(moveSelection(selected, key, columns(), hits.length));
      reveal();
      return true;
    }
  };
}

// view/ui/src/keyboard.ts
function handleViewerKey(e, root = document) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat)
    return;
  const target = e.target;
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), button, a:not(.tile), [role="listbox"], [role="option"]'))
    return;
  if (root.querySelector('.dropdown-trigger[aria-expanded="true"]') !== null)
    return;
  if (e.key === " ") {
    const play = root.querySelector('.asset .viewer-toolbar button.play, .chosen [data-part="toolbar"] button.play');
    if (play !== null && !play.disabled) {
      play.click();
      e.preventDefault();
    }
  } else if (e.key === "Enter" && !root.querySelector(".asset")) {
    const chosen = root.querySelector(".chosen");
    if (chosen !== null) {
      chosen.dispatchEvent(new Event("expand-asset"));
      e.preventDefault();
    }
  }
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
      scroll(spots.get(page)?.scroll ?? 0);
      return grid.update(viewOfGrid(grid.element));
    }
  };
}

// view/ui/src/header.ts
var SLOTS = [
  ["assets", "/", "coins"],
  ["packs", "/packs", "zip_folder"],
  ["bag", "/bag", "loot_bag"],
  ["settings", "/settings", "gear"]
];
function badgeText(n) {
  return n > 99 ? "99+" : String(n);
}
function createBar(opts) {
  const words = h("input", {
    type: "search",
    "aria-label": "search",
    oninput: () => opts.typed(words.value),
    onkeydown: (e) => {
      if (e instanceof KeyboardEvent && e.key === "Enter")
        opts.find(words.value);
    }
  });
  const tokens = h("span", { class: "tokens" });
  let scope = "this view";
  const scopes = ["all", "this view"].map((name) => {
    const el = h("button", { type: "button", class: "scope", onclick: () => {
      scope = name;
      pressed();
      opts.scoped(name);
    } }, name);
    return { name, el };
  });
  const pressed = () => {
    for (const s of scopes)
      s.el.setAttribute("aria-pressed", String(s.name === scope));
  };
  pressed();
  const count = h("span", { class: "counter-n" });
  const slots = SLOTS.map(([name, path, glyph]) => {
    const link = appLink(path, { class: "slot", "aria-label": name, title: name }, opts.follow, h("span", { class: "slot-face frame" }, pixelIcon(glyph)));
    if (name === "bag") {
      link.setAttribute("data-counter", "bag");
      link.append(count);
    }
    return { name, link };
  });
  const bar = {
    element: h("header", { class: "bar", "data-zone": "toolbar" }, appLink("/", { class: "logo" }, opts.follow, sprite("jar"), h("span", {}, "burk")), h("div", { class: "search frame" }, pixelIcon("magnifier"), tokens, words, h("span", { class: "scopes", role: "group", "aria-label": "scope" }, ...scopes.map((s) => s.el))), h("nav", {}, ...slots.map((s) => s.link))),
    words,
    get scope() {
      return scope;
    },
    showTokens: (shown) => tokens.replaceChildren(...shown),
    showView(view) {
      for (const s of slots) {
        if (s.name === view)
          s.link.setAttribute("aria-current", "page");
        else
          s.link.removeAttribute("aria-current");
      }
    },
    countBag(n) {
      count.replaceChildren(badgeText(n));
      count.hidden = n === 0;
    }
  };
  bar.countBag(0);
  return bar;
}

// view/ui/src/pack_row.ts
var SAMPLE_COUNT = 4;
function thumbKind(p) {
  if (p.error !== undefined)
    return "broken";
  const kinds = [["image", "mosaic"], ["model", "model"], ["audio", "audio"], ["font", "font"]];
  let best = "other";
  let most = 0;
  for (const [kind, thumb] of kinds) {
    const n = p.kinds[kind] ?? 0;
    if (n > most)
      [best, most] = [thumb, n];
  }
  return best;
}
function sampleFace(s) {
  if (s.kind !== "image" && s.kind !== "model")
    return kindIcon(s.kind);
  const img = h("img", {
    src: `/thumb/${encodeURIComponent(s.id)}`,
    alt: "",
    draggable: "false",
    loading: "lazy",
    onerror: () => img.replaceWith(kindIcon(s.kind))
  });
  return img;
}
function thumb(p) {
  const kind = thumbKind(p);
  if (kind !== "mosaic")
    return h("span", { class: "pack-thumb frame", "data-thumb": kind }, kind === "broken" ? icon("remove") : kindIcon(kind));
  const images = p.samples.filter((s) => s.kind === "image");
  const single = images.length < SAMPLE_COUNT;
  return h("span", { class: single ? "pack-thumb frame single" : "pack-thumb frame", "data-thumb": kind }, ...(single ? images.slice(0, 1) : images).map(sampleFace));
}
function packOpenPath(key) {
  return urlOfQuery({ q: "", pack: key });
}
function renderPackRow(p, selected, on) {
  const broken = p.error !== undefined;
  const status = broken ? "unreadable" : licenceText(p.licence);
  const look = broken ? "broken" : licenceLook(p.licence);
  const row = appLink(packOpenPath(p.key), { class: selected ? "pack-row frame selected" : "pack-row frame", "data-key": p.key, title: p.key, draggable: "false" }, on.select, thumb(p), h("span", { class: "pack-words" }, h("span", { class: "pack-name" }, p.name), ...broken ? [h("span", { class: "pack-error" }, p.error)] : []), h("span", { class: "pack-count" }, numberText(p.assets)), h("span", { class: "pack-size" }, sizeText(p.size)), h("span", { class: "pack-licence" }, h("span", { class: `pack-status mark frame ${look}`, title: status }, status)));
  row.addEventListener("dblclick", on.open);
  return row;
}

// view/ui/src/pack_side.ts
function renderPackSide(p, info, opts) {
  const failed = opts.failed;
  const strip = h("div", { class: "pack-samples" });
  for (let i = 0;i < SAMPLE_COUNT; i++) {
    const s = p.samples[i];
    strip.append(h("span", { class: `pack-sample frame ${s?.kind ?? "empty"}` }, ...s === undefined ? [] : [sampleFace(s)]));
  }
  const about = h("div", { class: "pack-about" }, h("h2", {}, p.name));
  if (info !== null) {
    const edit = async (words, remove) => (await putPackTags(p.key, remove ? { words, remove } : { words })).tags.map((word) => ({ word }));
    about.append(renderTags(info.tags.map((word) => ({ word })), { edit, failed, follow: opts.follow }));
    if (info.error === undefined)
      about.append(renderLicence(info, failed, opts.confirmed));
  }
  const open = p.error === undefined ? [button("open-pack primary", "open pack", opts.open)] : [];
  return h("section", { class: "pack-chosen", "data-key": p.key }, strip, about, h("div", { class: "pack-actions" }, ...open));
}
function rawLink(p, file, cls, ...children) {
  const id = p.ids[file] ?? "";
  return h("a", { class: cls, href: `/raw/${encodeURIComponent(id)}`, target: "_blank", rel: "noopener", title: `open ${file}`, "aria-label": `open ${file}` }, ...children);
}
function renderLicence(p, failed, confirmed) {
  const box = h("div", { class: "licence" });
  if (p.licence !== null) {
    drawConfirmed(box, p, p.licence);
    return box;
  }
  const files = p.candidates ?? [];
  const select = dropdown({ label: "licence file", options: [...files.map((f) => ({ value: f, label: f })), { value: "", label: "no licence file" }], onChange: () => link() });
  const label = h("input", { type: "text", "aria-label": "licence label", placeholder: "label" });
  const read = h("span", { class: "licence-read" });
  const link = () => read.replaceChildren(...select.value === "" ? [] : [rawLink(p, select.value, "candidate-file", icon("open"))]);
  link();
  const confirm = button("confirm-licence", "confirm", () => {
    const named = label.value.trim();
    const l = select.value === "" ? { none: true } : { file: select.value };
    confirm.disabled = true;
    putLicence(p.key, named === "" ? l : { ...l, label: named }).then((after) => {
      if (after.licence === null)
        return;
      drawConfirmed(box, after, after.licence);
      confirmed(after.licence);
    }, (e) => {
      confirm.disabled = false;
      failed(e instanceof Error ? e.message : String(e));
    });
  });
  box.append(h("div", { class: "licence-choice" }, select.element, read), h("div", { class: "licence-choice" }, h("span", { class: "field frame" }, label), confirm));
  return box;
}
function drawConfirmed(box, p, l) {
  const named = l.label !== undefined && l.label !== "";
  const file = l.file !== undefined && l.file !== "" ? rawLink(p, l.file, "licence-file", l.file, icon("open")) : h("span", { class: "licence-none" }, "no licence file");
  box.replaceChildren(file, ...named ? [h("span", { class: `mark frame ${licenceLook(l)}` }, l.label)] : []);
}

// view/ui/src/packs_view.ts
var TAB_ICONS = { all: "all", unconfirmed: "other", unreadable: "archive" };
function createPacksView(opts) {
  const tabs = h("div", { class: "tabs-slot", "data-zone": "tabs" });
  const count = h("h2", { class: "count" });
  const list = h("div", { class: "pack-list" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, count, list);
  const side = sidebar();
  let packs = [];
  let query = { tab: "all", q: "" };
  let selected = "";
  let selecting = 0;
  const open = (p) => {
    if (p.error === undefined)
      opts.follow(packOpenPath(p.key));
  };
  function draw() {
    const found = named(packs, query.q);
    tabs.replaceChildren(tabList("packs", "data-tab", PACK_TABS.map((tab) => ({
      name: tab,
      count: found.filter((p) => inTab(p, tab)).length,
      on: tab === query.tab,
      pick: () => opts.follow(packsPath({ ...query, tab })),
      icon: icon(TAB_ICONS[tab])
    }))));
    const listed = found.filter((p) => inTab(p, query.tab));
    if (selected !== "" && !listed.some((p) => p.key === selected)) {
      selected = "";
      selecting++;
      side.replaceChildren();
    }
    count.replaceChildren(`${numberText(listed.length)} ${listed.length === 1 ? "pack" : "packs"}`);
    const rows = listed.map((p) => renderPackRow(p, p.key === selected, { select: () => select(p), open: () => open(p) }));
    const at = list.scrollTop;
    list.replaceChildren(...rows.length > 0 ? rows : [h("p", { class: "nothing" }, "no packs")]);
    list.scrollTop = at;
  }
  function select(p) {
    if (selected === p.key && side.firstChild !== null)
      return;
    selected = p.key;
    for (const row of list.querySelectorAll(".pack-row"))
      row.classList.toggle("selected", row.getAttribute("data-key") === p.key);
    const mine = ++selecting;
    const show = (info) => {
      if (mine !== selecting)
        return;
      side.replaceChildren(renderPackSide(p, info, {
        failed: opts.failed,
        follow: opts.follow,
        open: () => open(p),
        confirmed: (licence) => {
          packs = opts.confirmed(p.key, licence);
          draw();
        }
      }));
    };
    show(null);
    opts.packInfo(p.key).then((info) => show(info), (e) => {
      if (mine === selecting)
        opts.failed(e instanceof Error ? e.message : String(e));
    });
  }
  return {
    tabs,
    panel,
    side,
    show(now, q) {
      packs = now;
      query = q;
      draw();
    }
  };
}

// view/ui/src/scope.ts
function scopedPath(scope, pathname, search, words) {
  if (scope === "all")
    return urlOfQuery({ q: words });
  if (pathname === "/packs")
    return packsPath({ ...queryOfPacks(search), q: words });
  return urlOfQuery(typedQuery(pathname, search, words));
}

// view/ui/src/settings_view.ts
function applyTheme(theme) {
  if (theme === "system" || theme === "")
    delete document.documentElement.dataset.theme;
  else
    document.documentElement.dataset.theme = theme;
}
function createSettingsView(saved, failed) {
  let value = { roots: [], games: "", theme: "system", hide_dotfiles: true, audio_trim_db: DEFAULT_TRIM_DB };
  let generation = 0;
  const roots = h("ul", { role: "list", "aria-label": "asset roots", class: "settings-roots" });
  const addInput = h("input", { "aria-label": "add root", placeholder: "~/more-assets" });
  const games = h("input", { "aria-label": "games folder", placeholder: "~/games" });
  const status = h("p", { role: "status" });
  const cacheStatus = h("p", { role: "status" });
  const group = h("div", { role: "group", "aria-label": "theme", class: "settings-themes" });
  const buttons = ["system", "dark", "light"].map((name) => h("button", {
    type: "button",
    class: "frame",
    onclick: () => {
      value.theme = name;
      applyTheme(name);
      drawTheme();
    }
  }, name));
  group.append(...buttons);
  const strip = h("button", {
    type: "button",
    class: "frame",
    onclick: () => {
      value.strip_audio_silence = !value.strip_audio_silence;
      drawStrip();
    }
  }, "strip audio silence");
  function drawStrip() {
    strip.setAttribute("aria-pressed", String(value.strip_audio_silence ?? false));
  }
  const threshold = trimThreshold(DEFAULT_TRIM_DB, (db) => {
    value.audio_trim_db = db;
  });
  const hideDotfiles = h("button", {
    type: "button",
    class: "frame",
    onclick: () => {
      value.hide_dotfiles = !(value.hide_dotfiles ?? true);
      drawHideDotfiles();
    }
  }, "hide dotfiles");
  function drawHideDotfiles() {
    hideDotfiles.setAttribute("aria-pressed", String(value.hide_dotfiles ?? true));
  }
  function drawTheme() {
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(["system", "dark", "light"][i] === value.theme)));
  }
  function drawRoots() {
    roots.replaceChildren(...value.roots.map((root, index) => h("li", {}, h("span", {}, root), h("button", { type: "button", "aria-label": "remove", class: "frame", onclick: () => {
      value.roots.splice(index, 1);
      drawRoots();
    } }, "×"))));
  }
  const add = h("button", { type: "button", class: "frame", onclick: () => {
    const root = addInput.value.trim();
    if (root !== "") {
      value.roots.push(root);
      addInput.value = "";
      drawRoots();
    }
  } }, "add");
  const save = h("button", { type: "button", class: "frame settings-save", disabled: "", onclick: () => {
    status.textContent = "";
    value.games = games.value;
    putSettings(value).then((result) => {
      value = result;
      saved(result);
      status.textContent = "saved (restart for root or games changes)";
    }).catch((e) => {
      failed(e instanceof Error ? e.message : String(e));
    });
  } }, "save");
  const panel = h("div", { class: "panel frame settings-panel" }, h("div", { class: "settings-fields" }, h("h2", {}, "asset roots"), roots, h("div", { class: "settings-add" }, addInput, add), h("h2", {}, "games folder"), games, h("h2", {}, "theme"), group, h("h2", {}, "defaults"), h("div", { role: "group", "aria-label": "defaults", class: "settings-defaults" }, trimGroup(strip, threshold), hideDotfiles)), h("div", { class: "settings-bottom" }, save, status));
  const rebuild = h("button", { type: "button", class: "frame", onclick: () => {
    cacheStatus.textContent = "";
    rebuildIndex().then((r) => {
      cacheStatus.textContent = `${r.packs} packs ${r.assets} assets`;
    }).catch((e) => {
      failed(e instanceof Error ? e.message : String(e));
    });
  } }, "rebuild index");
  const clear = h("button", { type: "button", class: "frame", onclick: () => {
    cacheStatus.textContent = "";
    clearThumbs().then((r) => {
      cacheStatus.textContent = `${r.removed} thumbnails cleared`;
    }).catch((e) => {
      failed(e instanceof Error ? e.message : String(e));
    });
  } }, "clear thumbnails");
  const side = h("aside", { class: "side frame settings-side", "data-zone": "sidebar" }, h("h2", {}, "cache"), rebuild, clear, cacheStatus, h("section", { class: "settings-credits" }, h("h2", {}, "credits"), h("p", {}, "1-bit pixel icons (cc0)"), h("p", {}, "monogram — vinícius menézio (cc0)"), h("p", {}, "karla — the karla project authors (ofl 1.1)"), h("p", {}, "three.js (mit)")));
  function load() {
    const current = ++generation;
    save.disabled = true;
    status.textContent = "";
    cacheStatus.textContent = "";
    settings().then((s) => {
      if (current !== generation)
        return;
      value = s;
      saved(s);
      applyTheme(s.theme);
      games.value = s.games;
      drawRoots();
      drawTheme();
      drawStrip();
      threshold.value = String(s.audio_trim_db ?? DEFAULT_TRIM_DB);
      drawHideDotfiles();
      save.disabled = false;
    }).catch((e) => {
      if (current === generation)
        failed(e instanceof Error ? e.message : String(e));
    });
  }
  return { panel, side, load };
}

// view/ui/src/thumb_queue.ts
var MAX_THUMB_BYTES = 32 * 1024 * 1024;
function createThumbQueue(options = {}) {
  const jobs = new Map;
  const waiting = [];
  const failed = new Set;
  let active = null;
  let timer;
  const connected = (job) => job.places.some((p) => p.isConnected);
  const alive = (job) => connected(job) && !job.controller.signal.aborted;
  const visible = (job) => job.places.some((place) => {
    if (!place.isConnected || typeof window === "undefined")
      return false;
    const element = place.nodeType === 1 ? place : place.parentElement;
    if (element === null || typeof element?.getBoundingClientRect !== "function")
      return false;
    const rect = element.getBoundingClientRect();
    const grid = element.closest?.(".grid")?.getBoundingClientRect();
    return rect.bottom > Math.max(0, grid?.top ?? 0) && rect.right > Math.max(0, grid?.left ?? 0) && rect.top < Math.min(window.innerHeight, grid?.bottom ?? window.innerHeight) && rect.left < Math.min(window.innerWidth, grid?.right ?? window.innerWidth);
  });
  const prune = () => {
    if (active !== null && !connected(active))
      active.controller.abort();
  };
  function end(job, made) {
    if (jobs.get(job.asset.id) === job)
      jobs.delete(job.asset.id);
    job.finish(made);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(next, options.delay ?? 120);
  }
  function make(a, format, place) {
    if (a.size > MAX_THUMB_BYTES || failed.has(a.id))
      return Promise.resolve(false);
    prune();
    let job = jobs.get(a.id);
    if (job?.controller.signal.aborted)
      job = undefined;
    if (job === undefined) {
      let finish = () => {
        return;
      };
      const done = new Promise((resolve) => finish = resolve);
      job = { asset: a, format, places: [], done, finish, controller: new AbortController };
      jobs.set(a.id, job);
      waiting.push(job);
    } else {
      const index = waiting.indexOf(job);
      if (index >= 0) {
        waiting.splice(index, 1);
        waiting.push(job);
      }
    }
    job.places.push(place);
    schedule();
    return job.done;
  }
  function next() {
    if (active !== null)
      return;
    for (let i = waiting.length - 1;i >= 0; i--) {
      if (!alive(waiting[i]))
        end(waiting.splice(i, 1)[0], false);
    }
    let index = waiting.length - 1;
    while (index >= 0 && !visible(waiting[index]))
      index--;
    if (index < 0)
      index = waiting.length - 1;
    const job = waiting.splice(index, 1)[0];
    if (job === undefined)
      return;
    active = job;
    const current = job;
    const check = setInterval(prune, 120);
    draw(current).then((made) => end(current, made), () => {
      if (alive(current))
        failed.add(current.asset.id);
      end(current, false);
    }).finally(() => {
      clearInterval(check);
      active = null;
      schedule();
    });
  }
  async function draw(job) {
    const bundle = await (options.load ?? (() => import(BUNDLE)))();
    if (!alive(job))
      return false;
    const res = await (options.fetch ?? fetch)(`/raw/${encodeURIComponent(job.asset.id)}`, { signal: job.controller.signal });
    if (!alive(job))
      return false;
    if (!res.ok)
      throw new Error(`${res.status} ${res.statusText}`);
    const data = await res.arrayBuffer();
    if (!alive(job))
      return false;
    const png = await bundle.snapshot(data, job.format);
    if (!alive(job))
      return false;
    await keep(job.asset.id, png);
    return true;
  }
  async function keep(id, png) {
    if (options.keep !== undefined)
      return options.keep(id, png);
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
  const tags = tagsOfQuery(q);
  if (tags.length > 0)
    return titled(`tag ${tags.join(" ")}`);
  return titled("every asset");
}
function routeTitle(pathname, search, packs, held) {
  const id = assetOfPath(pathname);
  if (id !== "")
    return held?.id === id ? assetTitle(held) : APP;
  if (["/packs", "/bag", "/export", "/shortlists", "/settings"].includes(pathname))
    return titled(pathname.slice(1));
  return searchTitle(search);
}

// view/ui/src/toast.ts
function createToaster(timeout = 6000) {
  const element = h("div", { class: "toast-stack" });
  const active = new Map;
  function remove(text) {
    const toast = active.get(text);
    if (toast === undefined)
      return;
    clearTimeout(toast.timer);
    toast.element.remove();
    active.delete(text);
  }
  function error(text) {
    if (text === "")
      return;
    const existing = active.get(text);
    if (existing !== undefined) {
      clearTimeout(existing.timer);
      existing.timer = setTimeout(() => remove(text), timeout);
      return;
    }
    if (active.size >= 3)
      remove(active.keys().next().value);
    const dismiss = h("button", { type: "button", "aria-label": "dismiss" }, "×");
    dismiss.addEventListener("click", () => remove(text));
    const toast = h("div", { class: "toast frame", role: "alert" }, h("span", {}, text), dismiss);
    active.set(text, { element: toast, timer: setTimeout(() => remove(text), timeout) });
    element.append(toast);
  }
  return { element, error, dispose: () => {
    for (const text of active.keys())
      remove(text);
    element.remove();
  } };
}

// view/ui/src/wave_queue.ts
var AT_ONCE2 = 2;
var CAPACITY2 = 512;
function createWaveQueue(load = loadPeaks, capacity = CAPACITY2) {
  const kept = new Map;
  const jobs = new Map;
  const waiting = [];
  const failed = new Set;
  let running = 0;
  function keep(id, peaks) {
    kept.delete(id);
    kept.set(id, peaks);
    if (kept.size > capacity)
      kept.delete(kept.keys().next().value);
  }
  function peaks(id) {
    const found = kept.get(id);
    if (found !== undefined)
      keep(id, found);
    return found;
  }
  function want(a, place, draw) {
    const known = peaks(a.id);
    if (known !== undefined)
      return draw(known);
    if (failed.has(a.id) || tooLarge(a.size))
      return;
    let job = jobs.get(a.id);
    if (job === undefined) {
      job = { asset: a, places: new Map };
      jobs.set(a.id, job);
      waiting.push(job);
    }
    job.places.set(place, draw);
    queueMicrotask(next);
  }
  function next() {
    while (running < AT_ONCE2) {
      const job = waiting.shift();
      if (job === undefined)
        return;
      const { id, size } = job.asset;
      const known = peaks(id);
      if (known !== undefined) {
        jobs.delete(id);
        for (const draw of job.places.values())
          draw(known);
        continue;
      }
      if (![...job.places.keys()].some((p) => p.isConnected)) {
        jobs.delete(id);
        continue;
      }
      running++;
      load(`/raw/${encodeURIComponent(id)}`, size, new AbortController().signal).then((got) => {
        if (got === null)
          return void failed.add(id);
        keep(id, got);
        for (const draw of job.places.values())
          draw(got);
      }, () => void failed.add(id)).finally(() => {
        jobs.delete(id);
        running--;
        next();
      });
    }
  }
  return { peaks, keep, want };
}

// view/ui/src/view_state.ts
function createSavedSettings(filterChanged) {
  const initialTheme = document.documentElement.dataset.theme;
  let theme = initialTheme === "dark" || initialTheme === "light" ? initialTheme : "system";
  const trim = createTrimDefault();
  let hideDotfiles;
  let revision = 0;
  function remember(s) {
    revision++;
    theme = s.theme;
    trim.set(s.strip_audio_silence ?? false, s.audio_trim_db ?? DEFAULT_TRIM_DB);
    const hide = s.hide_dotfiles ?? true;
    const changed = hideDotfiles !== undefined && hideDotfiles !== hide;
    hideDotfiles = hide;
    if (changed)
      filterChanged();
  }
  function apply() {
    if (location.pathname !== "/settings")
      applyTheme(theme);
  }
  function load() {
    const current = revision;
    settings().then((s) => {
      if (current !== revision)
        return;
      remember(s);
      apply();
    }).catch(() => {
      return;
    });
  }
  return { trim, remember, apply, load };
}
function createIndexedViews(grid, results, packsView, side, failed) {
  const state = {
    listing: packs(),
    listed: [],
    gridPage: "",
    gridCounts: {},
    gridTagCounts: {},
    gridTotal: 0,
    allTotals: new Map,
    forget() {
      state.gridPage = "";
      state.gridCounts = {};
      state.gridTagCounts = {};
      state.gridTotal = 0;
      state.allTotals.clear();
      const empty = { total: 0, counts: {}, hits: [] };
      grid.show(empty, async () => empty);
      results.showResults({ q: "" }, {}, {}, 0);
      state.listed = [];
      packsView.show([], queryOfPacks(""));
      state.listing = packs();
      state.listing.catch(failed);
      side.forgetPacks();
    }
  };
  return state;
}

// view/ui/src/main.ts
function boot() {
  const toaster = createToaster();
  const saved = createSavedSettings(() => {
    indexed.forget();
    if (location.pathname !== "/settings")
      route(true);
  });
  const { trim } = saved;
  const settingsView = createSettingsView(saved.remember, toaster.error);
  const screen = h("main", { "data-zone": "inventory" });
  const page = h("div", { class: "page" });
  let assetPage = null;
  const thumbs = createThumbQueue();
  const waves = createWaveQueue();
  const fonts = createFontQueue();
  const inBag = (id) => bag.has(id);
  const inspecting = { put: (id) => bag.toggle(id), inBag, follow, store: sessionStorage, thumbs, waves, fonts, trim, expand: openAsset, tagsChanged: refreshCounts, failed: toaster.error };
  const side = createSide(inspecting, packInfo);
  const grid = createGrid({ thumbs, waves, fonts, open: openAsset, counted: (total) => results.counted(total), chosen: side.choose, inBag });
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
    path: (pathname, query, words) => scopedPath(bar.scope, pathname, query, words)
  });
  const bar = createBar({ find: (words) => typing.entered(words), typed: (words) => typing.typed(words), scoped, follow });
  const indexed = createIndexedViews(grid, results, packsView, side, say);
  let shown = 0;
  const baseKey = (q) => urlOfQuery({ ...q, kind: undefined });
  function follow(path) {
    history.pushState({ followed: true }, "", path);
    route(true);
  }
  const here = () => location.pathname + location.search;
  function openAsset(a) {
    const state = { grid: indexed.gridPage };
    history.pushState(state, "", `/a/${encodeURIComponent(a.id)}`);
    route(false);
  }
  function collapse() {
    if (history.state !== null)
      history.back();
    else
      follow("/");
  }
  function confirmed(key, licence) {
    indexed.listed = indexed.listed.map((p) => p.key === key ? { ...p, licence } : p);
    indexed.listing = Promise.resolve(indexed.listed);
    side.forgetPacks();
    return indexed.listed;
  }
  function scoped(scope) {
    const words = bar.words.value;
    if (scope !== "all")
      return;
    const narrowed = location.pathname === "/packs" ? words !== "" : location.pathname === "/" && Object.keys(queryOfURL(location.search)).length > 1;
    if (narrowed)
      follow(urlOfQuery({ q: words }));
  }
  function say(e) {
    const text = e instanceof Error ? e.message : String(e);
    toaster.error(text);
  }
  function lay(tabs, inventory, beside) {
    screen.replaceChildren(...inventory === null ? [] : [inventory]);
    page.replaceChildren(...tabs === null ? [] : [tabs], screen, ...beside === null ? [] : [beside]);
  }
  function showTokens() {
    const q = location.pathname === "/" ? queryOfURL(location.search) : { q: "" };
    const activeTags = tagsOfQuery(q);
    const drop = (without) => follow(urlOfQuery({ ...q, q: bar.words.value, ...without }));
    const tokens = [];
    if (q.pack !== undefined) {
      const key = q.pack;
      const name = indexed.listed.find((p) => p.key === key)?.name ?? baseName(key).replace(/\.zip$/i, "");
      tokens.push(renderPackToken(name, () => drop({ pack: undefined })));
    }
    for (const tag of activeTags) {
      const rest = activeTags.filter((t) => t !== tag);
      tokens.push(renderTagMark(tag, () => drop({ tag: undefined, tags: rest.length > 0 ? rest : undefined })));
    }
    bar.showTokens(tokens);
  }
  function refreshCounts() {
    indexed.allTotals.clear();
    if (location.pathname !== "/") {
      indexed.gridPage = "";
      return;
    }
    const mine = shown;
    const q = queryOfURL(location.search);
    search({ ...q, limit: 1 }).then((r) => {
      if (mine !== shown || location.pathname !== "/")
        return;
      indexed.gridCounts = r.counts;
      indexed.gridTagCounts = r.tag_counts ?? {};
      indexed.gridTotal = r.total;
      if (q.kind === undefined)
        indexed.allTotals.set(baseKey(q), r.total);
      const allCount = q.kind === undefined ? r.total : indexed.allTotals.get(baseKey(q));
      results.showCounts(q, indexed.gridCounts, indexed.gridTagCounts, indexed.gridTotal, allCount);
    }).catch(() => {
      return;
    });
  }
  async function fillGrid(q, mine) {
    const first = await search({ ...q, limit: PAGE });
    if (mine !== shown)
      return;
    grid.show(first, (after, limit) => search({ ...q, limit, after: after === "" ? undefined : after }));
    const from = indexed.gridPage;
    indexed.gridPage = here();
    indexed.gridCounts = first.counts;
    indexed.gridTagCounts = first.tag_counts ?? {};
    indexed.gridTotal = first.total;
    if (q.kind === undefined)
      indexed.allTotals.set(baseKey(q), first.total);
    const allCount = q.kind === undefined ? first.total : indexed.allTotals.get(baseKey(q));
    results.showResults(q, first.counts, first.tag_counts, first.total, allCount);
    await spots.place(from, indexed.gridPage, q.kind, () => mine === shown);
  }
  function showSearch(fresh, mine) {
    side.forgetPacks();
    const q = queryOfURL(location.search);
    if (bar.words.value !== q.q)
      bar.words.value = q.q;
    lay(results.tabs, results.panel, side.element);
    if (!fresh && indexed.gridPage !== "" && indexed.gridPage === here()) {
      const allCount = q.kind === undefined ? indexed.gridTotal : indexed.allTotals.get(baseKey(q));
      results.showResults(q, indexed.gridCounts, indexed.gridTagCounts, indexed.gridTotal, allCount);
      side.choose(grid.selectedAsset);
      spots.back(indexed.gridPage).catch(say);
      return;
    }
    fillGrid(q, mine).catch((e) => {
      if (mine === shown)
        say(e);
    });
  }
  function showPacks(mine) {
    const q = queryOfPacks(location.search);
    if (bar.words.value !== q.q)
      bar.words.value = q.q;
    const entered = !packsView.panel.isConnected;
    if (indexed.listed.length > 0)
      packsView.show(indexed.listed, q);
    lay(packsView.tabs, packsView.panel, packsView.side);
    if (!entered)
      return;
    if (indexed.listed.length > 0)
      indexed.listing = packs();
    const asked = indexed.listing;
    asked.then((now) => {
      if (asked !== indexed.listing)
        return;
      const same = JSON.stringify(now) === JSON.stringify(indexed.listed) && packsView.tabs.firstChild !== null;
      indexed.listed = now;
      if (mine === shown && !same)
        packsView.show(now, q);
    }).catch((e) => {
      if (mine === shown)
        say(e);
    });
  }
  function expandedTabs(mine) {
    const from = gridOfState(history.state);
    const q = queryOfURL(from.slice(from.indexOf("?") + 1));
    const slot = tabsSlot();
    const draw = (counts, total) => {
      if (q.kind === undefined && total !== undefined)
        indexed.allTotals.set(baseKey(q), total);
      const allCount = q.kind === undefined ? total : indexed.allTotals.get(baseKey(q));
      slot.replaceChildren(renderTabs(counts, q.kind, (kind) => kind === q.kind ? collapse() : follow(urlOfQuery({ ...q, kind })), allCount));
    };
    if (from !== "" && from === indexed.gridPage)
      draw(indexed.gridCounts, indexed.gridTotal);
    else
      search({ ...q, limit: 1 }).then((r) => draw(r.counts, r.total)).catch((e) => {
        if (mine === shown)
          say(e);
      });
    return slot;
  }
  async function showAsset(id, mine) {
    bar.words.value = "";
    try {
      const [a, p] = await readAsset(id, grid.selectedAsset, side.packOf);
      if (mine !== shown)
        return;
      document.title = assetTitle(a);
      assetPage = renderAssetPage(a, p, inspecting, collapse);
      lay(expandedTabs(mine), assetPage.element, null);
    } catch (e) {
      if (mine !== shown)
        return;
      lay(null, null, sidebar());
      say(e);
    }
  }
  function showBagTab(tab) {
    bar.words.value = "";
    const zones = bagView.show(tab);
    lay(bagView.tabs, zones.panel, zones.side);
  }
  function showSettings() {
    bar.words.value = "";
    settingsView.load();
    lay(null, settingsView.panel, settingsView.side);
  }
  function route(fresh) {
    const { pathname } = location;
    saved.apply();
    const old = keyOfPackPath(pathname);
    if (old !== null) {
      history.replaceState(history.state, "", urlOfQuery({ q: "", pack: old, kind: kindOfPackSearch(location.search) }));
      return route(fresh);
    }
    if (pathname.startsWith("/shortlists/")) {
      history.replaceState(history.state, "", "/shortlists");
      return route(fresh);
    }
    const mine = ++shown;
    typing.end();
    spots.leave(indexed.gridPage, here());
    bagView.leave();
    assetPage?.leave();
    assetPage = null;
    document.title = routeTitle(pathname, location.search, indexed.listed, grid.selectedAsset);
    showTokens();
    const asset = assetOfPath(pathname);
    const bagTab = bagTabOf(pathname);
    const views = { "/packs": "packs", "/settings": "settings" };
    bar.showView(bagTab !== null ? "bag" : views[pathname] ?? "assets");
    if (pathname !== "/")
      side.choose(null);
    if (asset !== "")
      showAsset(asset, mine);
    else if (pathname === "/packs")
      showPacks(mine);
    else if (bagTab !== null)
      showBagTab(bagTab);
    else if (pathname === "/settings")
      showSettings();
    else
      showSearch(fresh, mine);
  }
  const redraw = () => void grid.update(viewOfGrid(grid.element)).catch(say);
  grid.element.addEventListener("scroll", redraw, { passive: true });
  window.addEventListener("resize", redraw);
  window.addEventListener("popstate", () => route(false));
  window.addEventListener("keydown", handleViewerKey);
  saved.load();
  document.body.replaceChildren(bar.element, page, toaster.element);
  bag.show(selectedIDs(sessionStorage));
  route(true);
  if (location.pathname === "/")
    bar.words.focus();
  const asked = indexed.listing;
  asked.then((p) => {
    if (asked !== indexed.listing)
      return;
    indexed.listed = p;
    showTokens();
  }).catch(say);
}
boot();
