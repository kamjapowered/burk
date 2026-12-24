// pack.ts: the pack page (/p/<key>, decisions/0013, 0017): the kind tabs
// with the pack's counts over the main panel (a jar, its name, "n assets",
// the error line, its grid), and the side: about (kind, size, what is
// inside, its tags, the packs nested in it), the licence (pack_licence.ts),
// the keys; above them, while many are picked, picked.ts's panel. the key travels as one escaped path segment, as
// /api/packs/<key> takes it; the tab's kind as ?kind=.
import { KINDS, putPackTags, type Pack, type PackInfo } from "./api";
import { numberText, renderTabs, RESULTS_ID, urlOfQuery } from "./bar";
import { icon, keycap, keyRow, panel, setKeyDoes, sprite } from "./components";
import { sizeText, tagWords } from "./detail";
import { h } from "./dom";
import { field } from "./header";
import { renderLicence } from "./pack_licence";

export { CANDIDATES_SHOWN, renderLicence } from "./pack_licence";

// packPath is the page url of the pack with key: /p/ and the key escaped
// as one segment, its / as %2F; with kind, the tab's ?kind=.
export function packPath(key: string, kind?: string): string {
  const path = `/p/${encodeURIComponent(key)}`;
  return kind === undefined || kind === "" ? path : `${path}?${new URLSearchParams({ kind })}`;
}

// keyOfPackPath is the key a pack page's location.pathname names, null
// when it is no pack page.
export function keyOfPackPath(pathname: string): string | null {
  const m = pathname.match(/^\/p\/([^/]+)$/);
  if (m === null) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null; // a stray % is no key
  }
}

// kindOfPackSearch is the tab a pack page's location.search names, undefined
// for all.
export function kindOfPackSearch(search: string): string | undefined {
  const kind = new URLSearchParams(search).get("kind") ?? "";
  return kind === "" ? undefined : kind;
}

// PACK_KEYS are the keys that work on the pack page.
export const PACK_KEYS: [string, string][] = [
  ["arrows", "move"],
  ["enter", "open"],
  ["space", "play"],
  ["x", "put in bag"],
  ["esc", "back"],
];

// nestedPacks are the packs of all nested in the pack with key, at any
// depth, by key: those whose key starts with key and !/.
export function nestedPacks(key: string, all: Pack[]): Pack[] {
  return all.filter((p) => p.key.startsWith(`${key}!/`)).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// insideText is about's inside fact: the packs nested in it and the files
// it holds but does not index ("52 packs, 7 not indexed"), "" for neither.
export function insideText(packs: number, notIndexed: number): string {
  const parts: string[] = [];
  if (packs > 0) parts.push(`${numberText(packs)} ${packs === 1 ? "pack" : "packs"}`);
  if (notIndexed > 0) parts.push(`${numberText(notIndexed)} not indexed`);
  return parts.join(", ");
}

// assetsText is the heading's count: "n assets".
export function assetsText(n: number): string {
  return `${numberText(n)} ${n === 1 ? "asset" : "assets"}`;
}

// PackPageOptions are what the pack page calls out to, and the search of
// the pack shown in its grid: its counts per kind (the pack's own when
// left out), its total and its kind (the tab).
export interface PackPageOptions {
  grid: HTMLElement; // the grid of the pack's assets, filled by the caller
  follow: (path: string) => void; // a link to another of the app's pages
  counts?: Record<string, number>;
  total?: number;
  kind?: string;
}

// PackPage is section.pack, and the search of the pack its grid shows: a
// tab switch redraws the tabs and the heading's count, nothing else, so
// what is half typed or picked on the side stays.
export interface PackPage {
  readonly key: string;
  readonly element: HTMLElement;
  showSearch(counts: Record<string, number>, total: number, kind: string | undefined): void;
  showVerb(verb: string): void; // what x does to the selected asset, on the keys' x row
  showPicked(panel: HTMLElement | null): void; // section.picked (picked.ts) atop the side, or none
}

// renderPackPage is p's page, section.pack[data-key]: the tabs and the
// panel, then aside.side with about, the licence and the keys. all is
// every pack, for the ones nested in p.
export function renderPackPage(p: PackInfo, all: Pack[], opts: PackPageOptions): HTMLElement {
  return createPackPage(p, all, opts).element;
}

export function createPackPage(p: PackInfo, all: Pack[], opts: PackPageOptions): PackPage {
  const tabs = h("div", { class: "tabs-slot" });
  const count = h("span", { class: "count" });
  const message = h("p", { class: "message" });
  const heading = h("div", { class: "heading" }, sprite("jar"), h("h2", {}, p.name), count);
  const main = h(
    "div",
    { class: "pack-main" },
    tabs,
    h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, heading, message, opts.grid),
  );
  const legend = panel("keys", "keys", null, ...PACK_KEYS.map(([k, d]) => keyRow(k, d)));
  const side = h("aside", { class: "side" }, renderAbout(p, nestedPacks(p.key, all), message, opts.follow), renderLicence(p, message), legend);
  let picked: HTMLElement | null = null;
  const page: PackPage = {
    key: p.key,
    element: h("section", { class: "pack", "data-key": p.key }, main, side),
    showSearch(counts: Record<string, number>, total: number, kind: string | undefined): void {
      // a tab switch pushes a history entry, as the search's tabs do.
      tabs.replaceChildren(renderTabs(counts, kind, (k) => opts.follow(packPath(p.key, k))));
      count.replaceChildren(assetsText(total));
    },
    showVerb(verb: string): void {
      setKeyDoes(legend, "x", verb);
    },
    showPicked(panel: HTMLElement | null): void {
      picked?.remove();
      picked = panel;
      if (panel !== null) side.prepend(panel);
    },
  };
  const counts = opts.counts ?? p.kinds;
  page.showSearch(counts, opts.total ?? (opts.kind === undefined ? KINDS.reduce((n, k) => n + (counts[k] ?? 0), 0) : (counts[opts.kind] ?? 0)), opts.kind);
  return page;
}

// renderAbout is section.about: dl.facts (kind, size, inside when it holds
// something, why when it is unreadable), the pack's tags and the packs nested in it.
function renderAbout(p: PackInfo, nested: Pack[], message: HTMLElement, follow: (path: string) => void): HTMLElement {
  const rows: [string, string][] = [
    ["kind", p.kind],
    ["size", sizeText(p.size)],
  ];
  const inside = insideText(nested.length, p.kinds.archive ?? 0);
  if (inside !== "") rows.push(["inside", inside]);
  if (p.error !== undefined) rows.push(["unreadable", p.error]);
  const facts = h("dl", { class: "facts" });
  for (const [term, value] of rows) facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  return panel("about", "about", null, facts, renderPackTags(p, message, follow), renderNested(nested, follow));
}

// renderPackTags is p's own tags, a .tags: a .tag.mark[data-tag] each, its
// a.tag-search the search filtered by it and a button that removes it;
// then the add field, whose words enter adds. an edit is PUT
// /api/packs/<key>/tags; the answer redraws them, an error goes to message.
export function renderPackTags(p: PackInfo, message: HTMLElement, follow: (path: string) => void): HTMLElement {
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", class: "tag-input", "aria-label": "tag the pack" });
  const edit = (words: string[], remove: boolean) => {
    putPackTags(p.key, remove ? { words, remove } : { words })
      .then((after) => {
        message.replaceChildren();
        if (!remove) input.value = "";
        draw(after);
      })
      .catch((e: unknown) => message.replaceChildren(e instanceof Error ? e.message : String(e)));
  };
  const draw = (now: PackInfo) => {
    list.replaceChildren(
      ...now.tags.map((t) =>
        h(
          "span",
          { class: "tag mark frame", "data-tag": t },
          appLink(urlOfQuery({ q: "", tag: t }), "tag-search", t, follow),
          h("button", { type: "button", class: "tag-remove", "aria-label": `remove ${t}`, onclick: () => edit([t], true) }, icon("remove")),
        ),
      ),
    );
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const words = tagWords(input.value);
    if (words.length > 0) edit(words, false);
  });
  draw(p);
  return h("div", { class: "tags" }, list, field("add", input, keycap("enter")));
}

// renderNested is a .nested: a link to the page of each of packs, by name;
// empty when there are none. an unreadable one says so.
export function renderNested(packs: Pack[], follow: (path: string) => void): HTMLElement {
  const link = (p: Pack) =>
    p.error === undefined
      ? appLink(packPath(p.key), "nested-pack", p.name, follow)
      : appLink(packPath(p.key), "nested-pack unreadable", `${p.name} (unreadable)`, follow);
  return h("div", { class: "nested" }, ...packs.map(link));
}

// appLink is a link to another of the app's pages: a plain click follows
// it without a reload; with a modifier, the browser's own way.
function appLink(path: string, cls: string, text: string, follow: (path: string) => void): HTMLElement {
  return h(
    "a",
    {
      class: cls,
      href: path,
      onclick: (e: Event) => {
        if (!(e instanceof MouseEvent) || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        follow(path);
      },
    },
    text,
  );
}
