// the 3d viewer's stand-in against the fake document: what is in the stage
// before, while and after viewer3d.js, stood in by a loader, draws.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { modelFormat, modelViewer, type Loader } from "./model_viewer";
import type { ModelScene } from "./viewer3d";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

const realFetch = globalThis.fetch;
beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
  globalThis.fetch = (() => Promise.resolve(new Response("model"))) as unknown as typeof fetch;
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  globalThis.fetch = realFetch;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  let resolve!: (scene: ModelScene) => void;
  let reject!: (e: unknown) => void;
  const opened = new Promise<ModelScene>((yes, no) => ([resolve, reject] = [yes, no]));
  const load: Loader = () => Promise.resolve({ openScene: () => opened });
  const failed: string[] = [];
  let disposed = 0;
  const scene: ModelScene = { clips: [], playing: false, toggle() {}, select() {}, loop() {}, dispose: () => void disposed++ };
  const asset = { id: "a/b", path: "m.glb" } as Asset;
  const viewer = modelViewer(asset, "glb", "/raw/a", { failed: (m) => void failed.push(m) }, load);
  const root = fake(viewer.element);
  const stage = elements(root).find((e) => classes(e).includes("stage"))!;
  const find = (name: string): FakeElement | undefined => elements(root).find((e) => classes(e).includes(name));
  return {
    viewer, stage, failed, find, reject,
    ready: () => resolve(scene),
    disposed: () => disposed,
    state: () => ({ poster: find("model-poster") !== undefined, loading: find("model-loading") !== undefined, busy: stage.getAttribute("aria-busy") }),
  };
}

const LOADING = { poster: true, loading: true, busy: "true" };
const CLEAR = { poster: false, loading: false, busy: null };

test("a model's stage holds its hidden thumbnail and a loading status at once, the stage busy", () => {
  const { state, find } = setup();
  expect(state()).toEqual(LOADING);
  const poster = find("model-poster")!;
  expect(poster.getAttribute("src")).toBe("/thumb/a%2Fb");
  expect(poster.getAttribute("alt")).toBe("");
  expect(poster.getAttribute("hidden")).not.toBeNull();
  const word = find("model-loading")!;
  expect([word.getAttribute("role"), word.textContent]).toEqual(["status", "loading"]);
});

test("the thumbnail shows once it loads", () => {
  const { find } = setup();
  fire(find("model-poster")!, "load");
  expect(find("model-poster")!.getAttribute("hidden")).toBeNull();
});

test("a thumbnail that is not there is removed and the model is still loading", () => {
  const { state, find } = setup();
  fire(find("model-poster")!, "error");
  expect(state()).toEqual({ ...LOADING, poster: false });
});

test("the thumbnail and the loading status go once the scene is drawn", async () => {
  const { state, ready } = setup();
  await settle();
  expect(state()).toEqual(LOADING);
  ready();
  await settle();
  expect(state()).toEqual(CLEAR);
});

test("a model that does not load leaves no loading status and says so", async () => {
  const { state, reject, failed } = setup();
  reject(new Error("corrupt"));
  await settle();
  expect(state()).toEqual(CLEAR);
  expect(failed).toEqual(["the model m.glb did not load: corrupt"]);
});

test("leaving while loading clears the stage, then disposes the late scene and reports nothing", async () => {
  const { viewer, state, ready, disposed, failed } = setup();
  await settle();
  viewer.leave();
  expect(state()).toEqual(CLEAR);
  ready();
  await settle();
  expect(disposed()).toBe(1);
  expect(failed).toEqual([]);
});

test("a load that fails after leaving reports nothing", async () => {
  const { viewer, reject, failed } = setup();
  await settle();
  viewer.leave();
  reject(new Error("aborted"));
  await settle();
  expect(failed).toEqual([]);
});

test("a .glb, an .fbx and an .obj are read, whatever their case, and no other model", () => {
  expect(["a.glb", "b/a.FBX", "a.Obj", "a.gltf", "a.blend"].map(modelFormat)).toEqual(["glb", "fbx", "obj", null, null]);
});
