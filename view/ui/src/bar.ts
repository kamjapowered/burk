// bar.ts: the search's parts: its words, its kind tabs, its tag mark and
// the pack filter, and the search they hold. the search lives
// in the page's url (/?q=…&kind=…&pack=…&tag=…), so back, forward, a reload and a
// pasted link all show it again.
import { KINDS, type Pack, type SearchQuery } from "./api";
import { icon, type IconName } from "./components";
import { h } from "./dom";

// queryOfURL is the search the url's query string holds (location.search,
// its ? included or not): q, and kind, pack and tag when they are set and
// not empty. nothing else in it is read.
export function queryOfURL(search: string): SearchQuery {
  const params = new URLSearchParams(search);
  const q: SearchQuery = { q: params.get("q") ?? "" };
  const kind = params.get("kind") ?? "";
  const pack = params.get("pack") ?? "";
  const tag = params.get("tag") ?? "";
  if (kind !== "") q.kind = kind;
  if (pack !== "") q.pack = pack;
  if (tag !== "") q.tag = tag;
  return q;
}

// urlOfQuery is the page url of q: /?q=…, then kind, pack and tag when
// set. limit and after are the grid's, never the url's.
export function urlOfQuery(q: SearchQuery): string {
  const params = new URLSearchParams({ q: q.q });
  if (q.kind !== undefined && q.kind !== "") params.set("kind", q.kind);
  if (q.pack !== undefined && q.pack !== "") params.set("pack", q.pack);
  if (q.tag !== undefined && q.tag !== "") params.set("tag", q.tag);
  return `/?${params}`;
}

// searchable says whether q asks for anything: words, a pack or a tag. a
// kind alone is no search, as burk search refuses it.
export function searchable(q: SearchQuery): boolean {
  return q.q.trim() !== "" || (q.pack ?? "") !== "" || (q.tag ?? "") !== "";
}

// renderPackFilter is the pack filter: a select.pack-filter whose first
// option, value "", is all packs, then an option per pack, its value the
// key and its text the name, the selected one marked selected. a change
// picks the chosen key, or none (undefined) for every pack.
export function renderPackFilter(packs: Pack[], selected: string | undefined, pick: (key: string | undefined) => void): HTMLElement {
  const option = (value: string, text: string) =>
    h("option", value === (selected ?? "") ? { value, selected: "" } : { value }, text);
  const select = h(
    "select",
    {
      class: "pack-filter",
      "aria-label": "pack",
      onchange: () => pick(select.value === "" ? undefined : select.value),
    },
    option("", "all packs"),
    ...packs.map((p) => option(p.key, p.name)),
  );
  return select;
}

// numberText is a number as the screen writes it: thousands grouped with a
// comma (118,037).
export function numberText(n: number): string {
  return n.toLocaleString("en-US");
}

// foundText is the panel's heading over the grid: "n found".
export function foundText(total: number): string {
  return `${numberText(total)} found`;
}

// headingText is the panel's heading over the grid for q: "n assets" when
// q has no words and no tag (every asset, of a kind or a pack), else "n found".
export function headingText(q: SearchQuery, total: number): string {
  void q;
  void total;
  return "";
}

// startText is the start screen's line: "search n assets in m packs".
export function startText(assets: number, packs: number): string {
  return `search ${numberText(assets)} ${assets === 1 ? "asset" : "assets"} in ${numberText(packs)} ${packs === 1 ? "pack" : "packs"}`;
}

// nothingText is nothing found's line: nothing matches “q”.
export function nothingText(q: string): string {
  return `nothing matches “${q}”`;
}

// RESULTS_ID is the id of the panel the kind tabs control (role=tabpanel).
export const RESULTS_ID = "results";

// renderTabs is the kind tabs: a .tabs[role=tablist] of button.tab.frame
// [role=tab], data-kind all then each kind of KINDS, each its icon, a
// .tab-label and a .tab-count (its kind's count, all their sum); the
// selected one (all when no kind) aria-selected="true" and .tab-on. a click
// on a kind's tab picks it; on the all tab, none (undefined).
export function renderTabs(counts: Record<string, number>, selected: string | undefined, pick: (kind: string | undefined) => void): HTMLElement {
  const all = KINDS.reduce((n, k) => n + (counts[k] ?? 0), 0);
  const tab = (kind: IconName, count: number, picks: string | undefined) => {
    const on = picks === selected;
    return h(
      "button",
      {
        type: "button",
        role: "tab",
        class: on ? "tab frame tab-on" : "tab frame",
        "data-kind": kind,
        "aria-selected": on ? "true" : "false",
        "aria-controls": RESULTS_ID,
        onclick: () => pick(picks),
      },
      icon(kind),
      h("span", { class: "tab-label" }, kind),
      h("span", { class: "tab-count" }, numberText(count)),
    );
  };
  return h(
    "div",
    { class: "tabs", role: "tablist", "aria-label": "kind" },
    tab("all", all, undefined),
    ...KINDS.map((k) => tab(k, counts[k] ?? 0, k)),
  );
}

// renderTagMark is the tag filter as a removable mark: when tag is set, a
// button.mark.frame.tag-mark carrying data-tag, its text the word and the
// remove glyph; a click removes the tag. with no tag, an empty element.
export function renderTagMark(tag: string | undefined, clear: () => void): HTMLElement {
  if (tag === undefined || tag === "") return h("span", { class: "tag-filter" });
  return h(
    "span",
    { class: "tag-filter" },
    h(
      "button",
      {
        type: "button",
        class: "mark frame tag-mark",
        "data-tag": tag,
        title: `only assets tagged ${tag}: click to search them all`,
        "aria-label": `remove the tag ${tag}`,
        onclick: () => clear(),
      },
      tag,
      icon("remove"),
    ),
  );
}
