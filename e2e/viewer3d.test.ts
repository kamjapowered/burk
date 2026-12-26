// the asset page's 3d viewer (decisions/0031): its bundle, and in a real
// browser on harness.ts's served root plus viewer3d_fixtures.ts's models,
// driven by viewer3d_drive.ts. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";
import type { Bones, Broken, Clips, Lazy, Leaving, Left, Orbited, Placeholder, Report, Shown, Single, Waiting } from "./viewer3d_drive";
import { writeModels } from "./viewer3d_fixtures";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
  // serve refreshes before each search, so the pack is indexed by the first.
  writeModels(join(dirname(served.games), "assets"));
  await cacheThumbs(served.url);
}, 120_000);

// cacheThumbs uploads a thumbnail for every model, so no grid these checks
// pass through renders one with a webgl context of its own. a server with no
// upload route renders none either.
async function cacheThumbs(url: string): Promise<void> {
  const res = await fetch(`${url}/api/search?pack=models3d&limit=200`);
  const { hits } = (await res.json()) as { hits: { id: string; path: string }[] };
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  for (const hit of hits.filter((h) => /\.(glb|fbx|obj)$/.test(h.path))) {
    await fetch(`${url}/api/thumbs/${hit.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ png }) });
  }
}

afterAll(async () => {
  await served?.stop();
});

// ran keeps each scenario's report, or why it failed: a scenario runs once,
// however many tests read it.
const ran = new Map<string, Report | Error>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  let report = ran.get(name);
  if (report === undefined) {
    try {
      report = drive<Report>(served, "viewer3d_drive.ts", `viewer3d-${name}`, name);
    } catch (e) {
      report = e as Error;
    }
    ran.set(name, report);
  }
  if (report instanceof Error) throw report;
  return report.result as R;
}

const repo = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");

test("package.json and bun.lock pin three and @types/three exactly", () => {
  const manifest = JSON.parse(read("package.json")) as Record<string, Record<string, string> | undefined>;
  const all = { ...manifest.dependencies, ...manifest.devDependencies };
  const lock = read("bun.lock");
  for (const name of ["three", "@types/three"]) {
    expect(all[name] ?? "").toMatch(/^[0-9]+\.[0-9]+\.[0-9]+$/);
    expect(lock).toContain(`"${name}@${all[name]}"`);
  }
});

test("three.js is bundled into static/viewer3d.js, never into app.js, and both recipes know it", () => {
  expect(existsSync(join(repo, "view/ui/static/viewer3d.js"))).toBe(true);
  expect(read("view/ui/static/viewer3d.js")).toContain("WebGLRenderer");
  expect(read("view/ui/static/app.js")).not.toContain("WebGLRenderer");
  const recipes = read("justfile");
  for (const recipe of ["js", "js-check"]) {
    const body = recipes.match(new RegExp(`^${recipe}:\\n((?:[ \\t]+.*\\n)+)`, "m"))?.[1] ?? "";
    expect(body).toContain("viewer3d.js");
    expect(body).toContain("app.js");
  }
});

test("the search and image, audio, font and other pages never load viewer3d.js; a .glb does", () => {
  const r = scenario<Lazy>("lazy");
  expect(r.before).toBe(0);
  expect(r.after).toBe(1);
}, 30_000);

test("a .glb, a .fbx and an .obj are drawn on a canvas, framed to the model, with no error", () => {
  for (const s of scenario<Shown[]>("shown")) {
    expect({ name: s.name, noPreview: s.noPreview, message: s.message }).toEqual({ name: s.name, noPreview: 0, message: "" });
    expect(s.filled).toBeGreaterThan(0.02);
    expect(s.filled).toBeLessThan(0.95);
  }
}, 30_000);

test("a .glb's embedded texture is drawn, under the page's content security policy", () => {
  const textured = scenario<Shown[]>("shown").find((s) => s.name === "textured.glb")!;
  expect(textured.red).toBeGreaterThan(0.02);
}, 30_000);

test("a static model has no animation controls", () => {
  for (const s of scenario<Shown[]>("shown")) {
    expect({ name: s.name, controls: s.controls }).toEqual({ name: s.name, controls: 0 });
  }
}, 30_000);

test("a drag orbits the model and the wheel zooms", () => {
  for (const o of scenario<Orbited[]>("orbit")) expect(o).toEqual({ name: o.name, dragged: true, wheeled: true });
}, 30_000);

test("a corrupt .glb, .fbx or .obj says so on the error line, with no uncaught error", () => {
  const r = scenario<Broken[]>("broken");
  expect(r.map((b) => b.name)).toEqual(["broken.glb", "broken.fbx", "broken.obj"]);
  for (const b of r) expect(b.message).not.toBe("");
}, 30_000);

test("an animated model has a clip select of its clips", () => {
  for (const c of scenario<Clips[]>("clips")) expect(c.options).toEqual(["Idle", "Walk"]);
}, 30_000);

test("choosing a clip in the select switches to it", () => {
  for (const c of scenario<Clips[]>("clips")) expect({ name: c.name, switched: c.switched }).toEqual({ name: c.name, switched: true });
}, 30_000);

test("the button plays and pauses the clip", () => {
  for (const c of scenario<Clips[]>("clips")) {
    expect({ name: c.name, held: c.held, clicked: c.clicked, advanced: c.advanced })
      .toEqual({ name: c.name, held: true, clicked: "pause", advanced: true });
  }
}, 30_000);

test("a .glb or .fbx of clips and bones alone is drawn, plays and switches clips", () => {
  const all = scenario<Bones[]>("bones");
  expect(all.map((b) => b.name)).toEqual(["bones.glb", "bones.fbx", "nodes.glb"]);
  for (const { themes: _, ...b } of all) {
    expect(b).toEqual({ name: b.name, options: ["Idle", "Walk"], held: true, clicked: "pause", advanced: true, switched: true });
  }
}, 60_000);

test("a model of bones alone is framed in the page and the sidebar, on dark and light", () => {
  for (const b of scenario<Bones[]>("bones")) {
    expect(b.themes.map((t) => t.theme)).toEqual(["dark", "light"]);
    for (const seen of b.themes.flatMap((t) => [t, t.sidebar])) {
      expect(seen.filled).toBeGreaterThan(0.02);
      expect(seen.filled).toBeLessThan(0.95);
    }
  }
}, 60_000);

test("an animated .fbx with a placeholder mesh plays its first clip and the others on the mannequin, framed as the bones alone are", () => {
  const p = scenario<Placeholder>("placeholder");
  expect({ held: p.held, advanced: p.advanced }).toEqual({ held: true, advanced: true });
  expect(p.clips).toEqual({ name: "speck.fbx", options: ["Walk", "Idle"], held: true, clicked: "pause", advanced: true, switched: true });
  // the placeholder is red, and a frame of it alone leaves no body in view.
  expect(p.red).toBe(0);
  expect(p.filled).toBeGreaterThan(p.bones / 2);
  expect(p.filled).toBeLessThan(p.bones * 2);
}, 60_000);

test("a model with one clip has a play button and no select", () => {
  expect(scenario<Single>("single")).toEqual({ play: 1, select: 0 });
}, 30_000);

test("while a model loads its cached thumbnail, or nothing on a 404, stands with a loading word, until a drawn canvas takes over", () => {
  const all = scenario<Waiting[]>("loading");
  expect(all).toHaveLength(8);
  for (const { drawn, ...w } of all) {
    expect(w).toEqual({ view: w.view, theme: w.theme, cached: w.cached, poster: w.cached, broken: 0, loading: true, busy: "true", left: 0, resized: 0 });
    expect(drawn).toBeGreaterThan(0.02);
  }
}, 60_000);

function wantDisposed(l: Left): void {
  expect(l.path).toBe("/packs");
  expect(l.opened).toBeGreaterThan(0);
  expect(l.live).toBe(0);
  expect(l.canvases).toBe(0);
  expect(l.frames).toBeLessThan(5);
}

test("leaving an expanded model for packs drops its canvas and context and stops its loop", () => {
  wantDisposed(scenario<Leaving>("leave").packs);
}, 30_000);
