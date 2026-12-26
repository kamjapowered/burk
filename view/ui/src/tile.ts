// tile.ts: one slot of the grid (decisions/0013): a 128 px framed face over
// the file's name. the class stays "tile", the grid's word for it.
import type { Asset } from "./api";
import { icon, kindIcon, sprite } from "./components";
import { h } from "./dom";
import type { ModelFormat } from "./model_load";
import { modelFormat } from "./model_viewer";
import { imageScale } from "./scale";
import type { ThumbQueue } from "./thumb_queue";
import type { FontQueue } from "./font_queue";
import type { WaveQueue } from "./wave_queue";
import { barsPath } from "./waveform";

// durationText is an audio tile's length: seconds with one decimal under a
// minute ("0.5 s", "12.0 s"), m:ss from a minute on ("1:05").
export function durationText(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// baseName is the file's name of path, without its folders.
export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

// extensionText is a file's face: its extension with the dot (".glb"); the
// kind when the name has none.
export function extensionText(name: string, kind: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? kind : name.slice(dot).toLowerCase();
}

// SPRITE_BOX is the square a slot draws an image in: whole-number scales
// of it, so an 11 × 9 sprite is drawn 9 times over, 99 × 81.
const SPRITE_BOX = 100;

// thumbOf is an <img> of a's /thumb, drawn at a whole-number scale into a
// box of box px when its size is known; one with no thumbnail (/thumb's
// 404) is replaced by its extension.
export function thumbOf(a: Asset, name: string, box: number): HTMLElement {
  const img = h("img", {
    src: `/thumb/${a.id}`,
    alt: "",
    draggable: "false",
    onerror: () => img.replaceWith(document.createTextNode(extensionText(name, a.kind))),
  });
  if (a.width !== undefined && a.height !== undefined && a.width > 0 && a.height > 0) {
    const scale = imageScale(a.width, a.height, box, box);
    img.style.width = `${Math.round(a.width * scale)}px`;
    img.style.height = `${Math.round(a.height * scale)}px`;
  }
  return img;
}

// modelThumbOf is an <img> of a model's /thumb. with none kept yet it gives
// way to the extension, and the thumbnail is drawn (thumb_queue.ts) and put
// in the extension's place; a model that gives none stays so.
function modelThumbOf(a: Asset, name: string, format: ModelFormat, thumbs?: ThumbQueue): HTMLElement {
  const extension = () => document.createTextNode(extensionText(name, a.kind));
  const img: HTMLImageElement = modelImage(a, () => {
    const text = extension();
    img.replaceWith(text);
    makeModelThumb(a, format, text, thumbs);
  });
  return img;
}

// A render shrunk into the slot is smoothed, unlike a pack's pixel art.
function modelImage(a: Asset, onerror: () => void): HTMLImageElement {
  const img = h("img", { src: `/thumb/${a.id}`, alt: "", draggable: "false", onerror });
  img.style.imageRendering = "auto";
  return img;
}

function makeModelThumb(a: Asset, format: ModelFormat, text: Node, thumbs?: ThumbQueue): void {
  void thumbs?.make(a, format, text).then((made) => {
    if (!made || !text.isConnected) return;
    const drawn = modelImage(a, () => drawn.replaceWith(document.createTextNode(extensionText(baseName(a.path), a.kind))));
    text.parentNode?.replaceChild(drawn, text);
  });
}

// A retained tile can lose its queued render while its grid is detached.
export function fillModelThumb(tile: HTMLElement, a: Asset, thumbs?: ThumbQueue): void {
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  const face = tile.childNodes[0];
  const text = face?.childNodes[0];
  if (format !== null && text?.nodeType === 3) makeModelThumb(a, format, text, thumbs);
}

// the box a tile's waveform is cut in, in px; .wave-bars is as large.
const WAVE_WIDTH = 112;
const WAVE_HEIGHT = 64;

// fillWave puts the waveform of a, an audio, in place of its tile's glyph,
// at once or when waves has decoded it; a tile that has it is left as it is.
export function fillWave(tile: HTMLElement, a: Asset, waves?: WaveQueue): void {
  if (a.kind !== "audio" || waves === undefined) return;
  const slot = tile.childNodes[0]?.childNodes[0] as HTMLElement | undefined;
  if (slot === undefined || (slot.childNodes[0] as HTMLElement).getAttribute("class") === "wave-bars") return;
  waves.want(a, slot, (peaks) => {
    const bars = h("div", { class: "wave-bars" });
    bars.style.clipPath = barsPath(peaks, WAVE_WIDTH, WAVE_HEIGHT);
    slot.replaceChildren(bars);
  });
}

export function fillFont(tile: HTMLElement, a: Asset, fonts?: FontQueue): void {
  if (a.kind !== "font" || fonts === undefined) return;
  const face = tile.childNodes[0]?.childNodes[0] as HTMLElement | undefined;
  if (face === undefined) return;
  fonts.want(a, face, (error) => {
    if (error === undefined) face.style.fontFamily = `"burk-${a.id}", sans-serif`;
  });
}

// faceOf is what a slot's face holds: an image its thumbnail on the
// checkerboard, a .glb, .fbx or .obj its thumbnail, an audio its glyph (until
// fillWave) and length, a font "Aa", anything else the file glyph and its extension.
function faceOf(a: Asset, name: string, thumbs?: ThumbQueue): Node[] {
  switch (a.kind) {
    case "image":
      return [thumbOf(a, name, SPRITE_BOX)];
    case "audio":
      return [h("div", { class: "tile-wave" }, icon("audio")), h("span", { class: "face-text" }, a.duration_ms === undefined ? extensionText(name, a.kind) : durationText(a.duration_ms))];
    case "video":
      return [icon("video"), h("span", { class: "face-text" }, extensionText(name, a.kind))];
    case "font":
      return [h("span", { class: "face-font" }, "Aa")];
  }
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  if (format !== null) return [modelThumbOf(a, name, format, thumbs)];
  return [icon("other"), h("span", { class: "face-text" }, extensionText(name, a.kind))];
}

// markTile draws a slot el selected or not and in the bag or not: the
// tile's and its face's classes, aria-selected, and the bag's mark on the
// face while in the bag.
export function markTile(el: HTMLElement, selected: boolean, inBag: boolean): void {
  el.setAttribute("class", `tile${selected ? " selected" : ""}${inBag ? " in-bag" : ""}`);
  el.setAttribute("aria-selected", selected ? "true" : "false");
  const f = el.childNodes[0] as HTMLElement | undefined;
  if (f === undefined) return;
  f.setAttribute("class", `face frame${selected ? " selected" : ""}`);
  const mark = [...f.childNodes].find((n) => n.nodeType === 1 && ((n as HTMLElement).getAttribute("class") ?? "").includes("bag-mark"));
  if (inBag && mark === undefined) f.appendChild(bagMark());
  if (!inBag && mark !== undefined) mark.parentNode?.removeChild(mark);
}

// bagMark is the bag's sprite in a slot's corner: the asset is in the bag.
function bagMark(): HTMLElement {
  const mark = sprite("bag");
  mark.setAttribute("class", "sprite sprite-bag bag-mark");
  return mark;
}

// renderTile is the slot of a, the index-th hit: an a.tile linking to its
// asset page, so the browser opens it in a new tab on ctrl, cmd or middle
// click, carrying data-id, data-index and data-kind, its .face.frame, and a
// .name under it holding the file's name, not its folders. it is out of the
// tab order (tabindex -1): arrows move through the grid, tab past it.
export function renderTile(a: Asset, index: number, inBag = false, thumbs?: ThumbQueue, waves?: WaveQueue, fonts?: FontQueue): HTMLElement {
  const name = baseName(a.path);
  const el = h(
    "a",
    { class: "tile", href: `/a/${encodeURIComponent(a.id)}`, tabindex: "-1", "data-id": a.id, "data-index": String(index), "data-kind": a.kind, title: a.path },
    h("div", { class: "face frame" }, ...faceOf(a, name, thumbs)),
    h("div", { class: "name" }, name),
  );
  if (inBag) markTile(el, false, true);
  fillWave(el, a, waves);
  fillFont(el, a, fonts);
  return el;
}

// bagFace is what a small slot shows of a: an image its thumbnail on the
// checkerboard, a font Aa, anything else its kind's glyph.
export function bagFace(a: Asset): Node {
  if (a.kind === "image") return thumbOf(a, baseName(a.path), 32);
  if (a.kind === "font") return h("span", { class: "bag-font" }, "Aa");
  return kindIcon(a.kind);
}
