// the grid's 3d thumbnails (decisions/0032): burk serve on harness.ts's
// root plus a pack of synthetic models, driven by thumb3d_drive.ts: a first
// visit that renders and uploads them, and a second that only reads them.
// run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";
import type { Report, Thumbs3d } from "./thumb3d_drive";
import { fbx, glb, IDLE, obj } from "./viewer3d_fixtures";

let served: Served | null = null;
let report: Report | Error | null = null;

beforeAll(async () => {
  served = await serve();
  const dir = join(dirname(served.games), "assets", "thumbs3d");
  mkdirSync(dir, { recursive: true });
  // first by path, so the queue meets it before the good ones.
  writeFileSync(join(dir, "aaa_broken.glb"), "glTF\x02\x00\x00\x00not a real model");
  writeFileSync(join(dir, "good_animated.glb"), glb({ clips: [IDLE] }));
  // a skeleton and its clips, no mesh.
  writeFileSync(join(dir, "good_bones.fbx"), fbx([IDLE], true));
  writeFileSync(join(dir, "good_bones.glb"), glb({ clips: [IDLE], rig: "skin" }));
  writeFileSync(join(dir, "good_box.obj"), obj());
  // the same skeleton with an exporter's placeholder mesh.
  writeFileSync(join(dir, "good_placeholder.glb"), glb({ clips: [IDLE], rig: "skin", speck: true }));
  writeFileSync(join(dir, "good_static.fbx"), fbx());
  writeFileSync(join(dir, "good_static.glb"), glb({ texture: true }));
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

// the drive runs once, however many tests read it.
function result(): Thumbs3d {
  if (served === null) throw new Error("burk serve did not start");
  if (report === null) {
    try {
      report = drive<Report>(served, "thumb3d_drive.ts", "thumb3d");
    } catch (e) {
      report = e as Error;
    }
  }
  if (report instanceof Error) throw report;
  return report.result!;
}

const GOOD = ["good_animated.glb", "good_bones.fbx", "good_bones.glb", "good_box.obj", "good_placeholder.glb", "good_static.fbx", "good_static.glb"];

test("a search with no 3d model never loads viewer3d.js", () => {
  expect(result().plainBundle).toBe(0);
}, 45_000);

test("a first visit loads viewer3d.js once and swaps each .glb, .fbx and .obj tile to its thumbnail", () => {
  const { first } = result();
  expect(first.bundle).toBe(1);
  expect(first.tiles.filter((t) => t.img !== "").map((t) => t.name)).toEqual(GOOD);
  for (const t of first.tiles.filter((t) => t.img !== "")) expect(t.img).toBe(`/thumb/${t.id}`);
}, 45_000);

test("a first visit uploads one framed, non-blank png per good model and none for the corrupt one", () => {
  const { first } = result();
  const good = first.tiles.filter((t) => GOOD.includes(t.name));
  expect(first.uploads.map((u) => u.id).sort()).toEqual(good.map((t) => t.id).sort());
  for (const u of first.uploads) expect([200, 204]).toContain(u.status);
  expect(first.pictures.map((p) => p.name)).toEqual(GOOD);
  for (const p of first.pictures) {
    expect({ name: p.name, type: p.type }).toEqual({ name: p.name, type: "image/png" });
    expect(Math.min(p.width, p.height)).toBeGreaterThanOrEqual(96);
    expect(p.filled).toBeGreaterThan(0.02);
    expect(p.filled).toBeLessThan(0.95);
  }
}, 45_000);

test("a skeleton with a placeholder mesh has the thumbnail it has without one", () => {
  const picture = (name: string) => result().first.pictures.find((p) => p.name === name)!.sha256;
  expect(picture("good_placeholder.glb")).toBe(picture("good_bones.glb"));
}, 45_000);

test("a corrupt .glb is tried, stays on its extension tile and throws nothing", () => {
  const { first } = result();
  const broken = first.tiles.find((t) => t.name === "aaa_broken.glb")!;
  expect(first.raw).toContain(broken.id);
  expect({ img: broken.img, face: broken.face }).toEqual({ img: "", face: ".glb" });
  expect(first.uncaught).toEqual([]);
}, 45_000);

test("rendering every tile uses one webgl context", () => {
  expect(result().first.contexts).toBe(1);
}, 45_000);

test("a second visit shows the cached thumbnails and never loads viewer3d.js", () => {
  const { second } = result();
  expect(second.tiles.map((t) => [t.name, t.img])).toEqual(second.tiles.map((t) => [t.name, `/thumb/${t.id}`]));
  expect(second.tiles.map((t) => t.name)).toEqual(GOOD);
  expect({ bundle: second.bundle, contexts: second.contexts, uploads: second.uploads.length, raw: second.raw.length })
    .toEqual({ bundle: 0, contexts: 0, uploads: 0, raw: 0 });
}, 45_000);
