// pack_row.ts: one line of the packs view: a thumbnail of what the pack
// holds, its name, its count and size, and one mark; a pack that cannot be
// read says why under its name.
import type { PackRow, PackSample } from "./api";
import { appLink, icon, kindIcon } from "./components";
import { licenceText, sizeText } from "./detail";
import { h } from "./dom";
import { urlOfQuery } from "./bar";

// SAMPLE_COUNT is how many samples /api/packs gives of a pack that has them.
export const SAMPLE_COUNT = 4;

// ThumbKind is what a pack's thumbnail draws.
export type ThumbKind = "broken" | "mosaic" | "model" | "audio" | "font" | "other";

// thumbKind is what p mostly holds; on a tie, what shows best.
export function thumbKind(p: Pick<PackRow, "kinds" | "error">): ThumbKind {
  if (p.error !== undefined) return "broken";
  const kinds: [string, ThumbKind][] = [["image", "mosaic"], ["model", "model"], ["audio", "audio"], ["font", "font"]];
  let best: ThumbKind = "other";
  let most = 0;
  for (const [kind, thumb] of kinds) {
    const n = p.kinds[kind] ?? 0;
    if (n > most) [best, most] = [thumb, n];
  }
  return best;
}

// sampleFace is a sample's thumbnail, or its kind's glyph when it has none.
export function sampleFace(s: PackSample): HTMLElement {
  if (s.kind !== "image" && s.kind !== "model") return kindIcon(s.kind);
  const img = h("img", {
    src: `/thumb/${encodeURIComponent(s.id)}`,
    alt: "",
    draggable: "false",
    loading: "lazy",
    onerror: () => img.replaceWith(kindIcon(s.kind)),
  });
  return img;
}

function thumb(p: PackRow): HTMLElement {
  const kind = thumbKind(p);
  if (kind !== "mosaic") return h("span", { class: "pack-thumb frame", "data-thumb": kind }, kind === "broken" ? icon("remove") : kindIcon(kind));
  const images = p.samples.filter((s) => s.kind === "image");
  const single = images.length < SAMPLE_COUNT;
  return h("span", { class: single ? "pack-thumb frame single" : "pack-thumb frame", "data-thumb": kind }, ...(single ? images.slice(0, 1) : images).map(sampleFace));
}

// packOpenPath is p's assets in the assets view.
export function packOpenPath(key: string): string {
  return urlOfQuery({ q: "", pack: key });
}

// renderPackRow is a.pack-row[data-key]: a click selects it, a double click
// opens it, a click with a modifier is the browser's.
export function renderPackRow(p: PackRow, selected: boolean, on: { select: () => void; open: () => void }): HTMLElement {
  const broken = p.error !== undefined;
  const status = broken ? "unreadable" : licenceText(p.licence);
  const look = broken ? " broken" : p.licence === null ? " unconfirmed" : "";
  const row = appLink(
    packOpenPath(p.key),
    { class: selected ? "pack-row selected" : "pack-row", "data-key": p.key, title: p.key, draggable: "false" },
    on.select,
    thumb(p),
    h("span", { class: "pack-words" }, h("span", { class: "pack-name" }, p.name), ...(broken ? [h("span", { class: "pack-error" }, p.error!)] : [])),
    h("span", { class: "pack-count" }, `${p.assets.toLocaleString("en-US")} ${p.assets === 1 ? "asset" : "assets"}`),
    h("span", { class: "pack-size" }, sizeText(p.size)),
    h("span", { class: "pack-licence" }, h("span", { class: `pack-status mark frame${look}` }, status)),
  );
  row.addEventListener("dblclick", on.open);
  return row;
}
