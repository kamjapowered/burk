// model_viewer.ts: the viewer of a .glb or .fbx: the stage viewer3d.js
// draws into and, for a model with clips, its controls: play / pause, loop
// and the clip's select. it never imports three.js: the bundle is fetched
// when the first model is opened (decisions/0031).
import type { Asset } from "./api";
import { selectField } from "./components";
import { h } from "./dom";
import type { Viewer, ViewerHooks } from "./viewer";
import type { ModelScene } from "./viewer3d";
import { loopButton, playButton, type Play } from "./viewer_controls";

// a variable, so that app.js's bundle does not take the module in.
export const BUNDLE: string = "/static/viewer3d.js";

// modelFormat is what viewer3d.js reads path as, null when it reads it not.
export function modelFormat(path: string): "glb" | "fbx" | null {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return ext === "glb" || ext === "fbx" ? ext : null;
}

// fillControls puts scene's controls in place and returns its play button.
function fillControls(place: HTMLElement, scene: ModelScene): Play {
  const play = playButton(() => {
    scene.toggle();
    play.show(scene.playing);
  });
  place.append(play.element, loopButton(true, (on) => scene.loop(on)));
  if (scene.clips.length > 1) {
    const select = h("select", { class: "clip-select", "aria-label": "clip" }, ...scene.clips.map((name, i) => h("option", { value: String(i) }, name)));
    select.addEventListener("change", () => {
      scene.select(select.selectedIndex);
      play.show(scene.playing);
    });
    place.append(selectField(select));
  }
  play.show(scene.playing);
  return play;
}

// modelViewer is a's orbit viewport of raw; a model that does not load or
// draw says so to failed. its controls are filled once its clips are known.
export function modelViewer(a: Asset, format: "glb" | "fbx", raw: string, hooks: ViewerHooks): Viewer {
  const stage = h("div", { class: "stage" });
  const controls = h("div", { class: "viewer-controls" });
  const left = new AbortController();
  let scene: ModelScene | null = null;
  const report = (what: string, e: unknown) => {
    if (!left.signal.aborted) hooks.failed?.(`the model ${a.path} did not ${what}: ${e instanceof Error ? e.message : String(e)}`);
  };
  // the scene is disposed by now: its controls go with it.
  const broke = (e: unknown) => {
    scene = null;
    controls.replaceChildren();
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
    let play: Play | null = null;
    const opened = await bundle.openScene(stage, await res.arrayBuffer(), format, left.signal, () => play?.show(false), broke, missing ? keep : undefined);
    if (left.signal.aborted) return opened.dispose();
    scene = opened;
    if (opened.clips.length === 0) return;
    play = fillControls(controls, opened);
    hooks.clipped?.(opened.clips.length);
  };
  open().catch((e: unknown) => report("load", e));
  return {
    element: h("div", { class: "viewer frame model" }, stage),
    controls,
    leave: () => {
      left.abort();
      scene?.dispose();
      scene = null;
    },
  };
}
