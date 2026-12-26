// bar.ts: the search's parts: its words, its kind tabs, its pack and tag
// tokens, its browsable tag-filter strip, and the search they hold. the
// search lives in the page's url (/?q=…&kind=…&pack=…&tag=…), so back,
// forward, a reload and a pasted link all show it again.
import { KINDS, tagsOfQuery, type SearchQuery } from "./api";
import { icon, type IconName } from "./components";
import { h } from "./dom";
import { tabList } from "./tabs";

// queryOfURL is the search the url's query string holds (location.search,
// its ? included or not): q, and kind, pack and repeatable tag when they
// are set and not empty. nothing else in it is read.
export function queryOfURL(search: string): SearchQuery {
  const params = new URLSearchParams(search);
  const q: SearchQuery = { q: params.get("q") ?? "" };
  const kind = params.get("kind") ?? "";
  const pack = params.get("pack") ?? "";
  const tags = tagsOfQuery({ tags: params.getAll("tag") });
  if (kind !== "") q.kind = kind;
  if (pack !== "") q.pack = pack;
  if (tags.length > 0) q.tags = tags;
  return q;
}

// urlOfQuery is the page url of q: /?q=…, then kind, pack and repeatable
// tag when set. limit and after are the grid's, never the url's.
export function urlOfQuery(q: SearchQuery): string {
  const params = new URLSearchParams({ q: q.q });
  if (q.kind !== undefined && q.kind !== "") params.set("kind", q.kind);
  if (q.pack !== undefined && q.pack !== "") params.set("pack", q.pack);
  for (const tag of tagsOfQuery(q)) params.append("tag", tag);
  return `/?${params}`;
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
  if (!everyAsset(q)) return foundText(total);
  return `${numberText(total)} ${total === 1 ? "asset" : "assets"}`;
}

// everyAsset says whether q lists every asset of its kind and pack: it
// holds no words and no tag, as burk search with no terms.
export function everyAsset(q: SearchQuery): boolean {
  return q.q.trim() === "" && tagsOfQuery(q).length === 0;
}

// nothingText is nothing found's line: nothing matches “q”.
export function nothingText(q: string): string {
  return `nothing matches “${q}”`;
}

// renderTabs is the kind tabs, data-kind all then each kind of KINDS, each
// with its glyph and its count (allCount when given, else their sum), the
// selected one (all when no kind) on. a click on a kind's tab picks it; on
// the all tab, none (undefined).
export function renderTabs(
  counts: Record<string, number>,
  selected: string | undefined,
  pick: (kind: string | undefined) => void,
  allCount?: number,
): HTMLElement {
  const all = allCount ?? KINDS.reduce((n, k) => n + (counts[k] ?? 0), 0);
  const tab = (kind: IconName, count: number, picks: string | undefined) => ({ name: kind, count, on: picks === selected, pick: () => pick(picks), icon: icon(kind) });
  return tabList("kind", "data-kind", [tab("all", all, undefined), ...KINDS.map((k) => tab(k, counts[k] ?? 0, k))]);
}

// sortedTagCounts returns non-zero tag counts sorted by count descending,
// then alphabetically.
export function sortedTagCounts(tagCounts: Record<string, number> | undefined): [string, number][] {
  if (tagCounts === undefined) return [];
  return Object.entries(tagCounts)
    .filter(([, count]) => count > 0)
    .sort(([a, ca], [b, cb]) => cb - ca || a.localeCompare(b));
}

// renderTagStrip is the browsable tag-filter strip over tagCounts: compact
// chips sorted by count descending then alphabetically, active tags marked
// with aria-pressed="true" and .tag-chip-on; clicking a chip toggles it.
export function renderTagStrip(
  tagCounts: Record<string, number> | undefined,
  activeTags: string[],
  toggle: (tag: string) => void,
): HTMLElement {
  const entries = sortedTagCounts(tagCounts);
  const active = new Set(activeTags);
  const strip = h(
    "div",
    { class: "tag-strip", role: "group", "aria-label": "tags" },
    ...entries.map(([tag, count]) => {
      const on = active.has(tag);
      return h(
        "button",
        {
          type: "button",
          class: on ? "mark frame tag-chip tag-chip-on" : "mark frame tag-chip",
          "data-tag": tag,
          "aria-pressed": String(on),
          onclick: () => toggle(tag),
        },
        h("span", { class: "tag-chip-name" }, tag),
        h("span", { class: "tag-chip-count" }, numberText(count)),
      );
    }),
  );
  strip.hidden = entries.length === 0;
  return strip;
}

// renderPackToken is the pack filter as a token of the search: button.mark
// [data-token=pack], the pack's name and the remove glyph; a click removes it.
export function renderPackToken(name: string, clear: () => void): HTMLElement {
  return h(
    "button",
    { type: "button", class: "token mark frame", "data-token": "pack", title: `only the pack ${name}`, "aria-label": `remove the pack ${name}`, onclick: () => clear() },
    h("span", { class: "token-text" }, name),
    icon("remove"),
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
        class: "token mark frame tag-mark",
        "data-token": "tag",
        "data-tag": tag,
        title: `only assets tagged ${tag}`,
        "aria-label": `remove the tag ${tag}`,
        onclick: () => clear(),
      },
      h("span", { class: "token-text" }, tag),
      icon("remove"),
    ),
  );
}
