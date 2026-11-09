// results.ts: a search's hits as a list.
import type { Asset, SearchResult } from "./api";
import { h } from "./dom";

// renderResults builds the results of page: how many matched in all, and a
// list with one item per hit.
export function renderResults(page: SearchResult): HTMLElement {
  const noun = page.total === 1 ? "asset" : "assets";
  return h(
    "section",
    { class: "results" },
    h("p", { class: "count" }, `${page.total} ${noun}`),
    h("ul", {}, ...page.hits.map(item)),
  );
}

// item is one hit: its path, its kind and its pack's name.
function item(a: Asset): HTMLLIElement {
  return h(
    "li",
    { "data-id": a.id },
    h("span", { class: "path" }, a.path),
    h("span", { class: "kind" }, a.kind),
    h("span", { class: "pack" }, a.pack_name ?? a.pack),
  );
}
