// tile.ts: one tile of the grid: the asset's face over its file's name.
import type { Asset } from "./api";
import { h } from "./dom";

// durationText is an audio tile's length: seconds with one decimal under a
// minute ("0.5 s", "12.0 s"), m:ss from a minute on ("1:05").
export function durationText(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// baseName is the file's name of path, without its folders.
function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

// extension is the name's extension, lowercase, without its dot; "" when it
// has none.
function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

// faceOf is what a tile shows of a above its name.
function faceOf(a: Asset, name: string): Node {
  switch (a.kind) {
    case "image": {
      // an image with no thumbnail (/thumb's 404) shows its extension instead.
      const img = h("img", {
        src: `/thumb/${a.id}`,
        alt: "",
        draggable: "false",
        onerror: () => img.replaceWith(document.createTextNode(extension(name) || a.kind)),
      });
      return img;
    }
    case "audio":
      if (a.duration_ms !== undefined) return document.createTextNode(durationText(a.duration_ms));
      break;
    case "font":
      return document.createTextNode("Aa");
  }
  return document.createTextNode(extension(name) || a.kind);
}

// renderTile is the tile of a, the index-th hit: a div.tile carrying
// data-id and data-index, its face, and a .name under it holding the file's
// name, not its folders. an image's face is an <img> of /thumb/<id>, an
// audio's its duration, a font's "Aa", anything else's its extension.
export function renderTile(a: Asset, index: number): HTMLElement {
  const name = baseName(a.path);
  return h(
    "div",
    { class: "tile", "data-id": a.id, "data-index": String(index), "data-kind": a.kind, title: a.path },
    h("div", { class: "face" }, faceOf(a, name)),
    h("div", { class: "name" }, name),
  );
}
