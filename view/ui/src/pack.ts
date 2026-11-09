// pack.ts: the pack page (/p/<key>): the pack's facts, its assets as a
// grid, its licence (the confirmed one, or the candidates to confirm), its
// tags, and the packs nested in it. the key travels as one escaped path
// segment, as /api/packs/<key> takes it.
import { KINDS, putLicence, putPackTags, type Licence, type Pack, type PackInfo } from "./api";
import { urlOfQuery } from "./bar";
import { tagWords } from "./detail";
import { h } from "./dom";

// packPath is the page url of the pack with key: /p/ and the key escaped
// as one segment, its / as %2F.
export function packPath(key: string): string {
  return `/p/${encodeURIComponent(key)}`;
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

// packFactsOf are p's facts, as burk info prints them, in its order: key,
// name, kind, size, and its assets with their count by kind ("4: image 2,
// other 2"). its tags and licence are not among them: the page edits them.
export function packFactsOf(p: PackInfo): [string, string][] {
  const kinds = KINDS.filter((k) => (p.kinds[k] ?? 0) > 0).map((k) => `${k} ${p.kinds[k]}`);
  const assets = kinds.length > 0 ? `${p.assets}: ${kinds.join(", ")}` : String(p.assets);
  return [
    ["key", p.key],
    ["name", p.name],
    ["kind", p.kind],
    ["size", String(p.size)],
    ["assets", assets],
  ];
}

// nestedPacks are the packs of all nested in the pack with key, at any
// depth, by key: those whose key starts with key and !/.
export function nestedPacks(key: string, all: Pack[]): Pack[] {
  return all.filter((p) => p.key.startsWith(`${key}!/`)).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// PackPageOptions are what the pack page calls out to.
export interface PackPageOptions {
  grid: HTMLElement; // the grid of the pack's assets, filled by the caller
  follow: (path: string) => void; // a link to another of the app's pages
}

// renderPackPage is p's page: section.pack[data-key], an aside with its
// facts in dl.facts, its licence, its tags, its licence candidates and the
// packs nested in it (from all), next to the grid of its assets. the
// candidates come after the tags: a pack can have hundreds, and what the
// owner types must not sit below them.
export function renderPackPage(p: PackInfo, all: Pack[], opts: PackPageOptions): HTMLElement {
  const facts = h("dl", { class: "facts" });
  for (const [name, value] of packFactsOf(p)) facts.append(h("dt", {}, name), h("dd", {}, value));
  const message = h("p", { class: "message" });
  const licence = renderLicence(p, message);
  const aside = h(
    "aside",
    {},
    facts,
    licence.status,
    renderPackTags(p, message, opts.follow),
    licence.candidates,
    renderNested(nestedPacks(p.key, all), opts.follow),
    message,
  );
  return h("section", { class: "pack", "data-key": p.key }, aside, opts.grid);
}

// say puts e's message in message.
function say(message: HTMLElement, e: unknown): void {
  message.replaceChildren(e instanceof Error ? e.message : String(e));
}

// rawLink is a link to the pack's file through /raw/<id>, opened in a tab
// of its own: a pdf or a text the browser shows, never embedded.
function rawLink(p: PackInfo, file: string, cls: string): HTMLElement {
  const id = p.ids[file] ?? "";
  return h("a", { class: cls, href: `/raw/${encodeURIComponent(id)}`, target: "_blank", rel: "noopener" }, file);
}

// CANDIDATES_SHOWN is how many licence candidates the page draws before
// "show all n" is clicked.
export const CANDIDATES_SHOWN = 10;

// LicenceParts are a pack's licence on its page, in two .licence boxes:
// its status, and its candidates, drawn apart so the tags sit between.
export interface LicenceParts {
  status: HTMLElement;
  candidates: HTMLElement;
}

// renderLicence is p's licence. status: the confirmed file linked
// (a.licence-file) or .licence-none, and its .licence-label; or else "not
// confirmed", input.licence-label-input and button.no-licence. candidates,
// while not confirmed: a .candidate[data-file] each, best first, its link
// and button.confirm-licence; the first CANDIDATES_SHOWN of them, then
// button.show-all, which draws the rest. a confirmation is PUT
// /api/packs/<key>/licence; the answer redraws both, an error goes to
// message.
export function renderLicence(p: PackInfo, message: HTMLElement): LicenceParts {
  const status = h("div", { class: "licence" });
  const candidates = h("div", { class: "licence licence-candidates" });
  const draw = (now: PackInfo) => {
    status.replaceChildren(h("h2", {}, "licence"));
    candidates.replaceChildren();
    if (now.licence !== null) {
      const l = now.licence;
      status.append(l.file !== undefined && l.file !== "" ? rawLink(now, l.file, "licence-file") : h("p", { class: "licence-none" }, "no licence file"));
      if (l.label !== undefined && l.label !== "") status.append(h("p", { class: "licence-label" }, l.label));
      return;
    }
    const label = h("input", { type: "text", class: "licence-label-input", placeholder: "label: CC0, itch.io personal + commercial", "aria-label": "licence label" });
    const confirm = (l: Licence) => {
      const named = label.value.trim();
      putLicence(now.key, named === "" ? l : { ...l, label: named })
        .then((after) => {
          message.replaceChildren();
          draw(after);
        })
        .catch((e: unknown) => say(message, e));
    };
    status.append(
      h("p", { class: "licence-unconfirmed" }, "not confirmed"),
      label,
      h("button", { type: "button", class: "no-licence", onclick: () => confirm({ none: true }) }, "no licence file"),
    );
    const files = now.candidates ?? [];
    if (files.length === 0) {
      candidates.append(h("p", { class: "licence-unknown" }, "no candidate: the pack holds no file named like a licence"));
      return;
    }
    const candidate = (file: string) =>
      h(
        "div",
        { class: "candidate", "data-file": file },
        rawLink(now, file, "candidate-file"),
        h("button", { type: "button", class: "confirm-licence", onclick: () => confirm({ file }) }, "this is the licence"),
      );
    candidates.append(h("h2", {}, "candidates"), ...files.slice(0, CANDIDATES_SHOWN).map(candidate));
    if (files.length > CANDIDATES_SHOWN) {
      const more = h(
        "button",
        {
          type: "button",
          class: "show-all",
          onclick: () => {
            more.remove();
            candidates.append(...files.slice(CANDIDATES_SHOWN).map(candidate));
          },
        },
        `show all ${files.length}`,
      );
      candidates.append(more);
    }
  };
  draw(p);
  return { status, candidates };
}

// renderPackTags is p's own tags, a .tags: a .tag[data-tag] each, with
// a.tag-search, the search filtered by it, and a button that removes it;
// an input.tag-input whose words Enter adds. an edit is PUT
// /api/packs/<key>/tags; the answer redraws them, an error goes to message.
export function renderPackTags(p: PackInfo, message: HTMLElement, follow: (path: string) => void): HTMLElement {
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", class: "tag-input", placeholder: "tag the pack: medieval, cozy", "aria-label": "tag the pack" });
  const edit = (words: string[], remove: boolean) => {
    putPackTags(p.key, remove ? { words, remove } : { words })
      .then((after) => {
        message.replaceChildren();
        if (!remove) input.value = "";
        draw(after);
      })
      .catch((e: unknown) => say(message, e));
  };
  const draw = (now: PackInfo) => {
    list.replaceChildren(
      ...now.tags.map((t) =>
        h(
          "span",
          { class: "tag", "data-tag": t },
          appLink(urlOfQuery({ q: "", tag: t }), "tag-search", t, follow),
          h("button", { type: "button", "aria-label": `remove ${t}`, onclick: () => edit([t], true) }, "×"),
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
  return h("div", { class: "tags" }, h("h2", {}, "tags"), list, input);
}

// renderNested is a .nested: a link to the page of each of packs, by name;
// empty when there are none.
export function renderNested(packs: Pack[], follow: (path: string) => void): HTMLElement {
  if (packs.length === 0) return h("div", { class: "nested" });
  return h(
    "div",
    { class: "nested" },
    h("h2", {}, "nested packs"),
    ...packs.map((p) => appLink(packPath(p.key), "nested-pack", p.name, follow)),
  );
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
