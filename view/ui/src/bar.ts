// bar.ts: the search bar's parts and the search it holds. the search lives
// in the page's url (/?q=…&kind=…&pack=…), so back, forward, a reload and a
// pasted link all show it again.
import type { Pack, SearchQuery } from "./api";

// queryOfURL is the search the url's query string holds (location.search,
// its ? included or not): q, and kind and pack when they are set and not
// empty. nothing else in it is read.
export function queryOfURL(search: string): SearchQuery {
  return { q: "" };
}

// urlOfQuery is the page url of q: /?q=…, then kind and pack when set.
// limit and after are the grid's, never the url's.
export function urlOfQuery(q: SearchQuery): string {
  return "";
}

// countText is the bar's count of a search: how many matched in all.
export function countText(total: number): string {
  return "";
}

// renderChips is the kind chips: a button.chip per kind of KINDS, in its
// order, carrying data-kind, the selected one aria-pressed="true" and the
// rest "false". a click on a chip picks its kind; on the selected one,
// picks none (undefined).
export function renderChips(selected: string | undefined, pick: (kind: string | undefined) => void): HTMLElement {
  return document.createElement("div");
}

// renderPackFilter is the pack filter: a select.pack-filter whose first
// option, value "", is every pack, then an option per pack, its value the
// key and its text the name, the selected one marked selected. a change
// picks the chosen key, or none (undefined) for every pack.
export function renderPackFilter(packs: Pack[], selected: string | undefined, pick: (key: string | undefined) => void): HTMLElement {
  return document.createElement("select");
}
