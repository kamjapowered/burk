// inspector.ts: the asset sidebar, section.chosen (decisions/0033 §5): its
// preview, the preview's toolbar, what the file is, and its actions pinned
// at the bottom, each zone at one place whatever the kind. while the asset
// is expanded (asset_page.ts) the preview is there, and the full path here.
import { putTags, type Asset, type PackInfo } from "./api";
import { createCopies, exportLine } from "./asset_copy";
import { urlOfQuery } from "./bar";
import { appLink, button, iconButton, pixelIcon } from "./components";
import { licenceLook, licenceText, shapeText, sizeText } from "./detail";
import { h } from "./dom";
import { renderTags, type TagWord } from "./tags";
import type { ThumbQueue } from "./thumb_queue";
import type { TrimDefault } from "./trim_default";
import type { FontQueue } from "./font_queue";
import type { WaveQueue } from "./wave_queue";
import { baseName } from "./tile";
import { bagFolder, bagVerb, GAME_KEY } from "./tray";
import { previewed, viewerOf, type ViewerHooks } from "./viewer";

// InspectorOptions are what the sidebar reads and calls out to.
export interface InspectorOptions {
  put: (id: string) => void; // put in bag, or take out
  inBag: (id: string) => boolean;
  follow: (path: string) => void; // an in-app link
  store: Pick<Storage, "getItem">; // sessionStorage: the game chosen and the folder, for copy
  thumbs: ThumbQueue; // keeps a model's thumbnail
  trim?: TrimDefault; // the saved strip_audio_silence
  fonts?: FontQueue;
  waves?: WaveQueue; // the peaks shared with the grid's tiles
  expand: (a: Asset) => void;
  decide?: (id: string, which: "pick" | "reject") => void; // a shortlist's item: its actions are pick and reject
  failed: (text: string) => void;
  tagsChanged?: () => void; // notified after PUT /api/tags succeeds
}

// Inspector is section.chosen of one asset; leave stops what it started.
export interface Inspector {
  readonly element: HTMLElement;
  readonly hooks: ViewerHooks; // what its viewer tells it, wherever that is
  showBag(): void; // put in bag or take out, as the bag now is
  fail(text: string): void;
  leave(): void;
}

// mark is one fact of the file, hugging its text; look is its colour's class.
function mark(text: string, look = ""): HTMLElement {
  return h("span", { class: `mark frame ${look}`.trim() }, text);
}

// zone is one of the sidebar's parts, at its fixed place.
function zone(name: string, ...children: Node[]): HTMLElement {
  return h("div", { "data-part": name }, ...children);
}

// tagsOf is a's owner tags (each a pack around it holds naming that pack)
// followed by its read-only derived tags not already in owner tags.
export function tagsOf(a: Asset): TagWord[] {
  const owner = (a.tags ?? []).map((word) => ({ word, from: a.pack_tags?.find((p) => p.tag === word)?.pack }));
  const owned = new Set(owner.map((t) => t.word));
  const derived = (a.derived_tags ?? []).filter((word) => !owned.has(word)).map((word) => ({ word, derived: true }));
  return [...owner, ...derived];
}

// createInspector is a's sidebar; p is its pack, null when it could not be
// read. a file not indexed (an archive) has no tags and no actions.
export function createInspector(a: Asset, p: PackInfo | null, opts: InspectorOptions, expanded: boolean): Inspector {
  const indexed = a.kind !== "archive";
  const fail = opts.failed;
  // with no preview the extension stands in the preview's place, said once.
  const shape = mark(shapeText(a));
  const shapes = previewed(a) ? [shape] : [];
  const hooks: ViewerHooks = {
    thumbs: opts.thumbs,
    trim: opts.trim,
    waves: opts.waves,
    fonts: opts.fonts,
    failed: fail,
    clipped: (n) => shape.replaceChildren(n === 1 ? "1 clip" : `${n} clips`),
  };

  const identity = zone(
    "identity",
    h("h2", { title: a.path }, baseName(a.path)),
    appLink(urlOfQuery({ q: "", pack: a.pack }), { class: "pack-link" }, opts.follow, p?.name ?? a.pack_name ?? a.pack),
    ...(expanded ? [h("p", { "data-part": "path" }, a.path)] : []),
    h("div", { class: "marks" }, ...shapes, mark(sizeText(a.size)), ...(p === null ? [] : [mark(licenceText(p.licence), licenceLook(p.licence))])),
  );
  identity.addEventListener("copy", (event) => {
    const selection = document.getSelection();
    if (selection?.toString().trim() !== baseName(a.path) || event.clipboardData === null) return;
    event.clipboardData.setData("text/plain", baseName(a.path));
    event.preventDefault();
  });
  if (indexed) {
    const edit = async (words: string[], remove: boolean) => {
      const updated = await putTags(remove ? { id: a.id, words, remove } : { id: a.id, words });
      opts.tagsChanged?.();
      return tagsOf(updated);
    };
    identity.append(renderTags(tagsOf(a), { edit, failed: fail, follow: opts.follow }));
  }

  const put = button("put-in-bag primary", "", () => opts.put(a.id));
  const showBag = () => put.replaceChildren(bagVerb(opts.inBag(a.id)));
  showBag();
  // the line an agent runs, the game and folder read as the press happens.
  const line = () => exportLine(a, opts.store.getItem(GAME_KEY) ?? "", bagFolder(opts.store));
  const copies = createCopies([["copy", "copy", line, () => pixelIcon("copy")]], fail);

  const { decide } = opts;
  const actions = decide !== undefined
    ? [button("pick primary", "pick", () => decide(a.id, "pick")), button("reject", "reject", () => decide(a.id, "reject"))]
    : indexed ? [put, copies.element] : [];

  const viewer = expanded ? null : viewerOf(a, hooks);
  const above: Node[] = [];
  if (viewer !== null) {
    const expand = iconButton("expand", "expand", pixelIcon("expand"), () => opts.expand(a));
    above.push(zone("preview", viewer.element), zone("toolbar", ...(viewer.controls === null ? [] : [viewer.controls, expand])));
  }
  const element = h("section", { class: "chosen", "data-id": a.id }, ...above, identity, zone("actions", ...actions));
  if (!expanded) element.addEventListener("expand-asset", () => opts.expand(a));
  return {
    element,
    hooks,
    showBag,
    fail,
    leave(): void {
      copies.leave();
      viewer?.leave();
    },
  };
}
