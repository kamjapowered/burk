// bar.ts: the search bar's parts and the search it holds. the search lives
// in the page's url (/?q=…&kind=…&pack=…&tag=…), so back, forward, a reload and a
// pasted link all show it again.
import { KINDS, type Pack, type SearchQuery } from "./api";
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

// countText is the bar's count of a search: how many matched in all.
export function countText(total: number): string {
  return `${total} ${total === 1 ? "asset" : "assets"}`;
}

// renderChips is the kind chips: a button.chip per kind of KINDS, in its
// order, carrying data-kind, the selected one aria-pressed="true" and the
// rest "false". a click on a chip picks its kind; on the selected one,
// picks none (undefined).
export function renderChips(selected: string | undefined, pick: (kind: string | undefined) => void): HTMLElement {
  return h(
    "div",
    { class: "chips" },
    ...KINDS.map((kind) =>
      h(
        "button",
        {
          type: "button",
          class: "chip",
          "data-kind": kind,
          "aria-pressed": kind === selected ? "true" : "false",
          onclick: () => pick(kind === selected ? undefined : kind),
        },
        kind,
      ),
    ),
  );
}

// renderTagChip is the tag filter's chip: when tag is set, a
// button.chip.tag-chip carrying data-tag, aria-pressed="true", its text the
// word; a click on it clears the tag. with no tag, an empty element.
export function renderTagChip(tag: string | undefined, clear: () => void): HTMLElement {
  if (tag === undefined || tag === "") return h("span", { class: "tag-filter" });
  return h(
    "span",
    { class: "tag-filter" },
    h(
      "button",
      {
        type: "button",
        class: "chip tag-chip",
        "data-tag": tag,
        "aria-pressed": "true",
        title: `only assets tagged ${tag}: click to search them all`,
        onclick: () => clear(),
      },
      `${tag} ×`,
    ),
  );
}

// renderPackFilter is the pack filter: a select.pack-filter whose first
// option, value "", is every pack, then an option per pack, its value the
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
    option("", "every pack"),
    ...packs.map((p) => option(p.key, p.name)),
  );
  return select;
}

// numberText is a number as the screen writes it: thousands grouped with a
// comma (118,037).
export function numberText(n: number): string {
  void n;
  return "";
}

// foundText is the panel's heading over the grid: "n found".
export function foundText(total: number): string {
  void total;
  return "";
}

// startText is the start screen's line: "search n assets in m packs".
export function startText(assets: number, packs: number): string {
  void assets;
  void packs;
  return "";
}

// nothingText is nothing found's line: nothing matches “q”.
export function nothingText(q: string): string {
  void q;
  return "";
}

// renderTabs is the kind tabs: a .tabs[role=tablist] of button.tab.frame
// [role=tab], data-kind all then each kind of KINDS, each a .tab-label and
// a .tab-count (its kind's count, all their sum); the selected one (all
// when no kind) aria-selected="true" and .tab-on. a click on a kind's tab
// picks it; on the all tab, none (undefined).
export function renderTabs(counts: Record<string, number>, selected: string | undefined, pick: (kind: string | undefined) => void): HTMLElement {
  void counts;
  void selected;
  void pick;
  return h("div", {});
}

// renderTagMark is the tag filter as a removable mark: when tag is set, a
// button.mark.frame.tag-mark carrying data-tag, its text the word and ×; a
// click removes the tag. with no tag, an empty element.
export function renderTagMark(tag: string | undefined, clear: () => void): HTMLElement {
  void tag;
  void clear;
  return h("span", {});
}
