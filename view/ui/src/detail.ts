// detail.ts: one asset's page, section.asset (decisions/0013, 0016): the
// main panel (the file's name, the error line, the viewer of viewer.ts)
// and the side (the pack with the asset's facts, put in bag, open pack;
// its tags; the keys that work there).
import { asset, putTags, type Asset, type PackInfo } from "./api";
import { createCopies, exportLine, type CopyButton } from "./asset_copy";
import { STEP_KEYS } from "./asset_step";
import { icon, keycap, keyRow, panel, setKeyDoes, sprite } from "./components";
import { h } from "./dom";
import { field } from "./header";
import { baseName, durationText } from "./tile";
import { bagVerb, foldersOf, GAME_KEY } from "./tray";
import type { ThumbQueue } from "./thumb_queue";
import { viewerOf } from "./viewer";

export { imageScale, scaleText } from "./scale";
export { previewOf } from "./viewer";

// assetFacts are a's facts as the side's pack panel lists them: path, kind
// with its extension (image · png), size (sizeText), dimensions (11 × 9) or
// duration (durationText) when known, and id.
export function assetFacts(a: Asset): [string, string][] {
  const name = baseName(a.path);
  const dot = name.lastIndexOf(".");
  const out: [string, string][] = [
    ["path", a.path],
    ["kind", dot <= 0 ? a.kind : `${a.kind} · ${name.slice(dot + 1).toLowerCase()}`],
    ["size", sizeText(a.size)],
  ];
  if (a.width !== undefined && a.height !== undefined) out.push(["dimensions", `${a.width} × ${a.height}`]);
  if (a.duration_ms !== undefined) out.push(["duration", durationText(a.duration_ms)]);
  out.push(["id", a.id]);
  return out;
}

// sizeText is a size as the side writes it: bytes under 1 KB (412 B), then
// KB, MB, GB of 1024, one decimal under 10 (6.2 KB), whole from 10 (18 KB).
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  let n = bytes / 1024;
  let unit = "KB";
  for (const next of ["MB", "GB"]) {
    if (n < 1024) break;
    n /= 1024;
    unit = next;
  }
  return n < 10 ? `${n.toFixed(1)} ${unit}` : `${Math.round(n)} ${unit}`;
}

// tagWords are the words typed into the tag field: split at spaces and
// commas, empty ones dropped, otherwise as typed. the server checks each
// and names the one it refuses.
export function tagWords(input: string): string[] {
  return input.split(/[\s,]+/).filter((w) => w !== "");
}

// readAsset reads the asset id and its pack (packOf, null when it failed):
// beside it when hint, the asset as a grid holds it, names the pack, else after.
export async function readAsset(id: string, hint: Asset | null, packOf: (key: string) => Promise<PackInfo | null>): Promise<[Asset, PackInfo | null]> {
  const [a, hinted] = await Promise.all([asset(id), hint?.id === id ? packOf(hint.pack) : null]);
  return [a, hinted !== null && hinted.key === a.pack ? hinted : await packOf(a.pack)];
}

// AssetPageOptions are what the asset page calls out to.
export interface AssetPageOptions {
  put: (id: string) => void; // put in bag, or take out
  follow: (path: string) => void; // an in-app link
  thumbs?: ThumbQueue; // keeps a model's thumbnail; none is when left out
  inBag?: boolean; // whether the bag holds the asset now; false when left out
  steps?: boolean; // whether ← and → step to the grid's other assets (asset_step.ts)
  store?: Pick<Storage, "getItem">; // sessionStorage: the game chosen (burk.game) and the folders, for copy export
}

// AssetPage is section.asset, the keys it answers (x, space), and its
// leaving, which stops what the viewer started.
export interface AssetPage {
  readonly element: HTMLElement;
  key(key: string): boolean; // whether the page used key
  showBag(inBag: boolean): void; // put in bag or take out, on the button and the x row
  fail(text: string): void; // says text on the error line
  leave(): void;
}

// renderAssetPage is a's page; p is its pack, null when it could not be
// read. a file not indexed (an archive) has no put in bag and no tags.
export function renderAssetPage(a: Asset, p: PackInfo | null, opts: AssetPageOptions): AssetPage {
  const message = h("p", { class: "message" });
  const heading = h("div", { class: "heading" }, h("h2", {}, baseName(a.path)));
  const viewer = viewerOf(a, {
    thumbs: opts.thumbs,
    scaled: (text) => {
      let scale = heading.querySelector(".scale");
      if (scale === null) heading.append((scale = h("span", { class: "scale" })));
      scale.textContent = text;
    },
    failed: (text) => message.replaceChildren(text),
    // a model's clips are known after the page is drawn: space joins its keys.
    playable: () => {
      const x = [...legend.querySelectorAll(".key")].find((k) => k.querySelector(".keycap")?.textContent === "x");
      x?.before(keyRow("space", "play"));
    },
  });
  const bagged = a.kind !== "archive";
  const verb = bagVerb(opts.inBag === true);
  const keys: [string, string][] = [...(viewer.toggle === null ? [] : [["space", "play"] as [string, string]]), ["x", verb], ["esc", "back"]];
  const steps = opts.steps === true ? STEP_KEYS : [];
  const legend = panel("keys", "keys", null, ...[...steps, ...(bagged ? keys : [["esc", "back"] as [string, string]])].map(([k, d]) => keyRow(k, d)));
  const copies = createCopies(copyButtons(a, opts.store, bagged), (text) => message.replaceChildren(text));
  const pack = renderAssetPack(a, p, opts, bagged, verb, copies.element);
  const side = h("aside", { class: "side" }, pack, ...(bagged ? [renderTags(a, message)] : []), legend);
  const element = h("section", { class: "asset", "data-id": a.id }, h("div", { class: "panel frame" }, heading, message, viewer.element), side);
  return {
    element,
    key(key: string): boolean {
      if (key === "x" && bagged) opts.put(a.id);
      else if (key === " " && viewer.toggle !== null) viewer.toggle();
      else return false;
      return true;
    },
    showBag(inBag: boolean): void {
      const verb = bagVerb(inBag);
      pack.querySelector("button.put-in-bag")?.replaceChildren(verb, keycap("x"));
      setKeyDoes(legend, "x", verb);
    },
    fail: (text: string) => message.replaceChildren(text),
    leave(): void {
      copies.leave();
      viewer.leave();
    },
  };
}

// renderAssetPack is the side's pack panel, section.asset-pack: the pack's
// name beside a jar, a's facts, put in bag or take out (verb, when bagged)
// and open pack, then copies.
function renderAssetPack(a: Asset, p: PackInfo | null, opts: AssetPageOptions, bagged: boolean, verb: string, copies: HTMLElement): HTMLElement {
  const facts = h("dl", { class: "facts" });
  for (const [term, value] of assetFacts(a)) facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  const href = `/p/${encodeURIComponent(a.pack)}`;
  const open = h("a", { class: "open-pack button frame pressable", href, onclick: (e: Event) => {
    e.preventDefault();
    opts.follow(href);
  } }, "open pack");
  const put = h("button", { type: "button", class: "put-in-bag button frame pressable primary", onclick: () => opts.put(a.id) }, verb, keycap("x"));
  const actions = h("div", { class: "actions" }, ...(bagged ? [put] : []), open);
  const section = panel("asset-pack", p?.name ?? a.pack_name ?? a.pack, null, facts, actions, copies);
  section.querySelector(".heading")?.prepend(sprite("jar"));
  return section;
}

// copyButtons are copy id and, when bagged, copy export: its line read from
// store as the press happens (none: no game, no folder).
export function copyButtons(a: Asset, store: Pick<Storage, "getItem"> | undefined, bagged: boolean): CopyButton[] {
  const id: CopyButton = ["copy-id", "copy id", () => a.id];
  if (!bagged) return [id];
  const line = () => exportLine(a, store?.getItem(GAME_KEY) ?? "", store === undefined ? "" : (foldersOf(store)[a.id] ?? ""));
  return [id, ["copy-export", "copy export", line]];
}

// renderTags is a's tags, section.tags: a .tag.mark[data-tag] each, then
// the add field, whose words enter adds. the asset's own tag has a button
// that removes it; a pack's tag has none, its title naming the pack, as
// only the pack's tags remove it. the server's answer redraws them; its
// error goes to message and changes nothing.
export function renderTags(a: Asset, message: HTMLElement): HTMLElement {
  const list = h("div", { class: "tag-list" });
  const input = h("input", { type: "text", class: "tag-input", "aria-label": "add tags" });
  const edit = (words: string[], remove: boolean) => {
    putTags(remove ? { id: a.id, words, remove } : { id: a.id, words })
      .then((after) => {
        message.replaceChildren();
        if (!remove) input.value = "";
        draw(after);
      })
      .catch((e: unknown) => message.replaceChildren(e instanceof Error ? e.message : String(e)));
  };
  const draw = (now: Asset) => {
    list.replaceChildren(
      ...(now.tags ?? []).map((t) => {
        const pack = now.pack_tags?.find((p) => p.tag === t);
        if (pack !== undefined) return h("span", { class: "tag mark frame pack-tag", "data-tag": t, title: `a tag of the pack ${pack.pack}` }, t);
        const remove = h("button", { type: "button", class: "tag-remove", "aria-label": `remove ${t}`, onclick: () => edit([t], true) }, icon("remove"));
        return h("span", { class: "tag mark frame", "data-tag": t }, t, remove);
      }),
    );
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const words = tagWords(input.value);
    if (words.length > 0) edit(words, false);
  });
  draw(a);
  return panel("tags", "tags", null, list, field("add", input, keycap("enter")));
}
