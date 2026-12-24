// model_viewer.ts: the asset page's viewer of a .glb or .fbx: the stage
// viewer3d.js draws into and, for a model with clips, play / pause, the
// scrubber, the time and the clip's select. it never imports three.js: the
// bundle is fetched when the first model is opened (decisions/0031).
import type { Asset } from "./api";
import { keycap } from "./components";
import { h } from "./dom";
import { durationText } from "./tile";
import type { Viewer, ViewerHooks } from "./viewer";
import type { ModelScene } from "./viewer3d";

// a variable, so that app.js's bundle does not take the module in.
export const BUNDLE: string = "/static/viewer3d.js";

// modelFormat is what viewer3d.js reads path as, null when it reads it not.
export function modelFormat(path: string): "glb" | "fbx" | null {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return ext === "glb" || ext === "fbx" ? ext : null;
}

// controlsOf are a clip's controls and what redraws them.
function controlsOf(scene: ModelScene): { element: HTMLElement; toggle: () => void; draw: () => void } {
  const label = h("span", { class: "play-label" }, "play");
  const played = h("div", { class: "played" });
  const time = h("p", { class: "time" });
  const draw = () => {
    const text = scene.playing ? "pause" : "play";
    if (label.textContent !== text) label.textContent = text;
    played.style.width = `${scene.seconds > 0 ? (scene.time / scene.seconds) * 100 : 0}%`;
    time.textContent = `${durationText(scene.time * 1000)} of ${durationText(scene.seconds * 1000)}`;
  };
  const toggle = () => {
    scene.toggle();
    draw();
  };
  const progress = h("div", {
    class: "progress frame",
    onclick: (e: Event) => {
      const at = (e as MouseEvent).clientX - progress.getBoundingClientRect().left - progress.clientLeft;
      if (progress.clientWidth > 0) scene.seek(at / progress.clientWidth);
      draw();
    },
  }, played);
  const play = h("button", { type: "button", class: "play button frame pressable", onclick: toggle }, label, keycap("space"));
  const element = h("div", { class: "clip-controls" }, play, progress, time);
  if (scene.clips.length > 1) {
    const select = h("select", { class: "clip-select", "aria-label": "clip" }, ...scene.clips.map((c, i) => h("option", { value: String(i) }, c.name)));
    select.addEventListener("change", () => {
      scene.select(select.selectedIndex);
      draw();
      // focused, it would keep space from the page.
      select.blur();
    });
    element.append(select);
  }
  draw();
  return { element, toggle, draw };
}

// modelViewer is a's orbit viewport of raw; a model that does not load or
// draw says so in the error line. its toggle is set once clips are known.
export function modelViewer(a: Asset, format: "glb" | "fbx", raw: string, hooks: ViewerHooks): Viewer {
  const stage = h("div", { class: "stage" });
  const element = h("div", { class: "viewer frame model" }, stage);
  const left = new AbortController();
  let scene: ModelScene | null = null;
  const viewer: Viewer = {
    element,
    toggle: null,
    leave: () => {
      left.abort();
      scene?.dispose();
      scene = null;
    },
  };
  const report = (what: string, e: unknown) => {
    if (!left.signal.aborted) hooks.failed?.(`the model ${a.path} did not ${what}: ${e instanceof Error ? e.message : String(e)}`);
  };
  // the scene is disposed by now: its controls go with it.
  const broke = (e: unknown) => {
    scene = null;
    viewer.toggle = null;
    element.querySelector(".clip-controls")?.remove();
    report("render", e);
  };
  // uncached says whether a's thumbnail is still to be made; a failed ask is no.
  const uncached = async () => {
    const res = await fetch(`/thumb/${encodeURIComponent(a.id)}`, { method: "HEAD", signal: left.signal });
    return res.status === 404;
  };
  // a thumbnail that is not kept is made again by the grid: nothing to report.
  const keep = (png: Blob) => void hooks.thumbs?.keep(a.id, png).catch(() => undefined);
  const open = async () => {
    const missing = hooks.thumbs !== undefined && (await uncached().catch(() => false));
    const bundle = (await import(BUNDLE)) as typeof import("./viewer3d");
    const res = await fetch(raw, { signal: left.signal });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    let draw: () => void = () => undefined;
    const opened = await bundle.openScene(stage, await res.arrayBuffer(), format, left.signal, () => draw(), broke, missing ? keep : undefined);
    if (left.signal.aborted) return opened.dispose();
    scene = opened;
    if (opened.clips.length === 0) return;
    const controls = controlsOf(opened);
    element.append(controls.element);
    draw = controls.draw;
    viewer.toggle = controls.toggle;
    hooks.playable?.();
  };
  open().catch((e: unknown) => report("load", e));
  return viewer;
}
