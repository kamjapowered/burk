// viewer.ts: the asset page's viewer, one per kind (decisions/0013, the
// viewer component): an image at a whole-number scale on the checkerboard
// (an svg only ever in an <img>), a sound with figma's own player (play,
// a progress bar, the time) over an <audio> without the browser's
// controls, a font's sample field and three lines in it, a .glb's or .fbx's
// orbit viewport (model_viewer.ts), or "no preview" and the extension.
import type { Asset } from "./api";
import { icon, keycap } from "./components";
import { h } from "./dom";
import { field } from "./header";
import { modelFormat, modelViewer } from "./model_viewer";
import { imageScale, scaleText } from "./scale";
import type { ThumbQueue } from "./thumb_queue";
import { baseName, durationText, extensionText } from "./tile";

// ViewerHooks are what a viewer tells the page around it.
export interface ViewerHooks {
  thumbs?: ThumbQueue; // where a model's thumbnail goes when none is kept
  scaled?: (text: string) => void; // an image's scale, as the heading writes it
  failed?: (message: string) => void; // the error line
  playable?: () => void; // toggle was set, after the viewer was made
}

// Viewer is a viewer's element, its sound's or clip's play / pause when it
// has one, and what leaving the page undoes: the sound stops, the font's
// face, the image's observer and the model's scene go.
export interface Viewer {
  element: HTMLElement;
  toggle: (() => void) | null;
  leave: () => void;
}

const stay = () => undefined;

// SAMPLE is a font's sample line until the owner types another.
const SAMPLE = "the quick brown fox jumps over the lazy dog";

// FONT_LINES are the lines a font is shown in under its field, larger
// first: the sample (null), the capitals, the small letters and digits;
// each with its size in css px, figma's 56 and its 0.6 and 0.4.
const FONT_LINES: [string | null, number][] = [
  [null, 56],
  ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", 33.6],
  ["abcdefghijklmnopqrstuvwxyz 0123456789", 22.4],
];

// viewerOf is a's viewer, .viewer.frame.<image|audio|font|model|none>.
export function viewerOf(a: Asset, hooks: ViewerHooks): Viewer {
  const raw = `/raw/${encodeURIComponent(a.id)}`;
  switch (a.kind) {
    case "image":
      return imageViewer(a, raw, hooks);
    case "audio":
      return audioViewer(a, raw, hooks);
    case "font":
      return fontViewer(a, raw, hooks);
  }
  const format = a.kind === "model" ? modelFormat(a.path) : null;
  return format === null ? noViewer(a) : modelViewer(a, format, raw, hooks);
}

// noViewer says there is no preview, and the extension.
function noViewer(a: Asset): Viewer {
  const ext = extensionText(baseName(a.path), a.kind);
  return {
    element: h(
      "div",
      { class: "viewer frame none" },
      icon("other"),
      h("p", { class: "no-preview" }, "no preview"),
      h("p", { class: "ext" }, a.kind === "archive" ? `${ext} · not indexed` : ext),
    ),
    toggle: null,
    leave: stay,
  };
}

// previewOf is a's viewer alone, for a page that needs nothing back: never
// a model's, whose scene must be left.
export function previewOf(a: Asset): HTMLElement {
  return (a.kind === "model" ? noViewer(a) : viewerOf(a, {})).element;
}

// imageViewer draws an <img> of raw at imageScale of the viewer's box, now
// and whenever the box changes. sizes go through the cssom: the page's
// policy refuses style attributes.
function imageViewer(a: Asset, raw: string, hooks: ViewerHooks): Viewer {
  const img = h("img", { src: raw, alt: a.path });
  const viewer = h("div", { class: "viewer frame image" }, img);
  const fit = () => {
    const k = imageScale(img.naturalWidth, img.naturalHeight, viewer.clientWidth, viewer.clientHeight);
    img.style.width = `${img.naturalWidth * k}px`;
    img.style.height = `${img.naturalHeight * k}px`;
    hooks.scaled?.(scaleText(k));
  };
  let observer: ResizeObserver | null = null;
  img.addEventListener(
    "load",
    () => {
      fit();
      observer = new ResizeObserver(fit);
      observer.observe(viewer);
    },
    { once: true },
  );
  return { element: viewer, toggle: null, leave: () => observer?.disconnect() };
}

// audioViewer is figma's player over an <audio> of raw: play (pause while
// it plays), the progress bar that seeks where it is clicked, the time; a
// sound that does not play says so in the error line.
function audioViewer(a: Asset, raw: string, hooks: ViewerHooks): Viewer {
  const audio = h("audio", { src: raw, preload: "metadata" });
  const label = h("span", { class: "play-label" }, "play");
  const played = h("div", { class: "played" });
  const length = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (a.duration_ms ?? 0) / 1000);
  // toggle draws the button at once: the play event comes a moment later.
  const toggle = () => {
    // a pause before the sound starts cuts its play short: not an error.
    if (audio.paused) audio.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) hooks.failed?.(`the sound did not play: ${e instanceof Error ? e.message : String(e)}`);
    });
    else audio.pause();
    draw();
  };
  const progress = h("div", {
    class: "progress frame",
    onclick: (e: Event) => {
      const at = (e as MouseEvent).clientX - progress.getBoundingClientRect().left - progress.clientLeft;
      if (progress.clientWidth > 0) audio.currentTime = Math.min(1, Math.max(0, at / progress.clientWidth)) * length();
    },
  }, played);
  const time = h("p", { class: "time" }, `${durationText(0)} of ${durationText(a.duration_ms ?? 0)}`);
  const draw = () => {
    const total = length();
    label.textContent = audio.paused ? "play" : "pause";
    played.style.width = `${total > 0 ? (audio.currentTime / total) * 100 : 0}%`;
    time.textContent = `${durationText(audio.currentTime * 1000)} of ${durationText(total * 1000)}`;
  };
  for (const type of ["loadedmetadata", "play", "pause", "timeupdate", "seeked", "ended"]) audio.addEventListener(type, draw);
  const play = h("button", { type: "button", class: "play button frame pressable", onclick: toggle }, label, keycap("space"));
  // an <audio> taken out of the page plays on.
  return { element: h("div", { class: "viewer frame audio" }, play, progress, time, audio), toggle, leave: () => audio.pause() };
}

// fontViewer is a field for the sample line, then once the font loads
// from raw the FONT_LINES in it; a font that does not load says so in the
// error line.
function fontViewer(a: Asset, raw: string, hooks: ViewerHooks): Viewer {
  const lines = h("div", { class: "font-lines" });
  let sample: HTMLElement | null = null;
  const input = h("input", {
    type: "text",
    class: "sample-input",
    value: SAMPLE,
    oninput: () => {
      if (sample !== null) sample.textContent = input.value;
    },
  });
  const family = `burk-${a.id}`;
  const face = new FontFace(family, `url(${raw})`);
  document.fonts.add(face);
  face
    .load()
    .then(() => {
      lines.replaceChildren(
        ...FONT_LINES.map(([text, size]) => {
          const line = h("div", { class: "font-sample" }, text ?? input.value);
          line.style.fontFamily = `"${family}"`;
          line.style.fontSize = `${size}px`;
          if (text === null) sample = line;
          return line;
        }),
      );
    })
    .catch((e: unknown) => hooks.failed?.(`the font did not load: ${e instanceof Error ? e.message : String(e)}`));
  return { element: h("div", { class: "viewer frame font" }, field("sample", input), lines), toggle: null, leave: () => document.fonts.delete(face) };
}
