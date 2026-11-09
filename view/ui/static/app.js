// view/ui/src/api.ts
async function search(query) {
  const params = new URLSearchParams({ q: query.q });
  if (query.kind !== undefined)
    params.set("kind", query.kind);
  if (query.pack !== undefined)
    params.set("pack", query.pack);
  if (query.limit !== undefined)
    params.set("limit", String(query.limit));
  const res = await fetch(`/api/search?${params}`);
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

// view/ui/src/results.ts
function renderResults(page) {
  const noun = page.total === 1 ? "asset" : "assets";
  return h("section", { class: "results" }, h("p", { class: "count" }, `${page.total} ${noun}`), h("ul", {}, ...page.hits.map(item)));
}
function item(a) {
  return h("li", { "data-id": a.id }, h("span", { class: "path" }, a.path), h("span", { class: "kind" }, a.kind), h("span", { class: "pack" }, a.pack_name ?? a.pack));
}

// view/ui/src/main.ts
function boot() {
  const results = h("div", {});
  const message = h("p", { class: "message" });
  async function run(words) {
    if (words.trim() === "")
      return;
    try {
      results.replaceChildren(renderResults(await search({ q: words })));
      message.replaceChildren();
    } catch (e) {
      message.replaceChildren(e instanceof Error ? e.message : String(e));
    }
  }
  const bar = h("input", {
    type: "search",
    placeholder: "search: door*, footstep wav",
    "aria-label": "search",
    onkeydown: (e) => {
      if (e instanceof KeyboardEvent && e.key === "Enter")
        run(bar.value);
    }
  });
  document.body.replaceChildren(h("header", {}, bar), h("main", {}, message, results));
  bar.focus();
}
boot();
