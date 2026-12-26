// viewer.ts: an asset's viewer, one per kind, for the sidebar's preview and
// the expanded one (decisions/0033): the preview alone, nothing over it,
// and its controls, which the page puts under it. an image at a
// whole-number scale on the checkerboard (an svg only ever in an <img>), a
// sound's waveform (audio_viewer.ts), a font's specimen, a .glb's, .fbx's
// or .obj's orbit viewport (model_viewer.ts), or the file's extension.
import type { Asset } from "./api";
import { audioViewer } from "./audio_viewer";
import { videoViewer } from "./video_viewer";
import { icon } from "./components";
import { h } from "./dom";
import { modelFormat, modelViewer } from "./model_viewer";
import { imageScale, scaleText } from "./scale";
import type { ThumbQueue } from "./thumb_queue";
import type { TrimDefault } from "./trim_default";
import { createFontQueue, type FontQueue } from "./font_queue";
import type { WaveQueue } from "./wave_queue";
import { baseName, extensionText } from "./tile";

// ViewerHooks are what a viewer tells the page around it.
export interface ViewerHooks {
  thumbs?: ThumbQueue; // where a model's thumbnail goes when none is kept
  trim?: TrimDefault; // whether a sound starts trimmed
  fonts?: FontQueue;
  waves?: WaveQueue; // the peaks already decoded, and where new ones go
  failed?: (message: string) => void; // a preview failure
  clipped?: (clips: number) => void; // a model's clips, once it is read
}

// Viewer is a viewer's element, .viewer.frame.<image|audio|video|font|model|none>,
// its controls (null when nothing previews), and what leaving the page
// undoes: the sound stops, the font's pin is released, the image's
// observer disconnects and the model's scene goes.
export interface Viewer {
  element: HTMLElement;
  controls: HTMLElement | null;
  leave: () => void;
}

// SAMPLE is a font's first line until the owner types another; the capitals
// and the digits follow it.
const SAMPLE = "Aa Bb Cc";
const FONT_LINES = ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789"];

// viewerOf is a's viewer.
export function viewerOf(a: Asset, hooks: ViewerHooks): Viewer {
  const raw = `/raw/${encodeURIComponent(a.id)}`;
  switch (a.kind) {
    case "image":
      return imageViewer(a, raw, hooks);
    case "audio":
      return audioViewer(a, raw, hooks);
    case "video":
      return videoViewer(a, raw, hooks);
    case "font":
      return fontViewer(a, hooks);
  }
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  return format === null ? noViewer(a) : modelViewer(a, format, raw, hooks);
}

// previewed says whether a has a preview; any other file shows its extension.
export function previewed(a: Asset): boolean {
  return ["image", "audio", "video", "font"].includes(a.kind) || (a.kind === "model" && modelFormat(a.path) !== null);
}

// noViewer is the file glyph and the extension of a file with no preview.
function noViewer(a: Asset): Viewer {
  return {
    element: h("div", { class: "viewer frame none" }, icon("other"), h("p", { class: "ext no-preview" }, extensionText(baseName(a.path), a.kind))),
    controls: null,
    leave: () => undefined,
  };
}

// previewOf is a's viewer alone, for a page that needs nothing back: never
// a model's, whose scene must be left.
export function previewOf(a: Asset): HTMLElement {
  return (a.kind === "model" ? noViewer(a) : viewerOf(a, {})).element;
}

// imageViewer draws an <img> of raw at imageScale of the viewer's box, now
// and whenever the box changes, the scale its control. sizes go through the
// cssom: the page's policy refuses style attributes.
function imageViewer(a: Asset, raw: string, hooks: ViewerHooks): Viewer {
  const img = h("img", { src: raw, alt: a.path });
  const viewer = h("div", { class: "viewer frame image" }, img);
  const scale = h("span", { class: "scale" });
  const fit = () => {
    const k = imageScale(img.naturalWidth, img.naturalHeight, viewer.clientWidth, viewer.clientHeight);
    img.style.width = `${img.naturalWidth * k}px`;
    img.style.height = `${img.naturalHeight * k}px`;
    scale.replaceChildren(scaleText(k));
  };
  let observer: ResizeObserver | null = null;
  let left = false;
  img.addEventListener("error", () => { if (!left) hooks.failed?.(`the image ${a.path} did not load`); });
  img.addEventListener(
    "load",
    () => {
      fit();
      observer = new ResizeObserver(fit);
      observer.observe(viewer);
    },
    { once: true },
  );
  return { element: viewer, controls: h("div", { class: "viewer-controls" }, scale), leave: () => { left = true; observer?.disconnect(); } };
}

// fontViewer is, once the shared queue loads the font, the sample typed in its
// control over FONT_LINES; a font that does not load says so to failed.
function fontViewer(a: Asset, hooks: ViewerHooks): Viewer {
  const family = `burk-${a.id}`;
  const line = (text: string) => {
    const el = h("p", { class: "font-sample" }, text);
    el.style.fontFamily = `"${family}", sans-serif`;
    return el;
  };
  const sample = line(SAMPLE);
  const input = h("input", {
    type: "text",
    class: "sample-input",
    "aria-label": "sample text",
    value: SAMPLE,
    oninput: () => sample.replaceChildren(input.value),
  });
  const element = h("div", { class: "viewer frame font" });
  let left = false;
  const fonts = hooks.fonts ?? createFontQueue();
  const unpin = fonts.pin(a.id);
  fonts.want(a, element, (error) => {
    if (left) return;
    if (error !== undefined) {
      hooks.failed?.(`the font did not load: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    element.replaceChildren(sample, ...FONT_LINES.map(line));
  }, true);
  return {
    element,
    controls: h("div", { class: "viewer-controls" }, h("span", { class: "field frame" }, input)),
    leave: () => { left = true; unpin(); },
  };
}
