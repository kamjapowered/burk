// the asset page's 3d viewer (decisions/0031): its bundle, and in a real
// browser on harness.ts's served root plus viewer3d_fixtures.ts's models,
// driven by viewer3d_drive.ts. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";
import type { Broken, Clips, Lazy, Leaving, Left, Orbited, Report, Shown, Single, Stepped } from "./viewer3d_drive";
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
  for (const hit of hits.filter((h) => /\.(glb|fbx)$/.test(h.path))) {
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

test("the search and image, audio, font and obj pages never load viewer3d.js; a .glb does", () => {
  const r = scenario<Lazy>("lazy");
  expect(r.before).toBe(0);
  expect(r.after).toBe(1);
}, 30_000);

test("a .glb and a .fbx are drawn on a canvas, framed to the model, with no error", () => {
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

test("a static model has no animation controls and no space key", () => {
  for (const s of scenario<Shown[]>("shown")) {
    expect({ name: s.name, controls: s.controls }).toEqual({ name: s.name, controls: 0 });
    expect(s.keys.map(([cap]) => cap)).not.toContain("space");
    expect(s.keys.map(([cap]) => cap)).toContain("x");
  }
}, 30_000);

test("a drag orbits the model and the wheel zooms", () => {
  for (const o of scenario<Orbited[]>("orbit")) expect(o).toEqual({ name: o.name, dragged: true, wheeled: true });
}, 30_000);

test("a corrupt .glb or .fbx says so on the error line, with no uncaught error", () => {
  const r = scenario<Broken[]>("broken");
  expect(r.map((b) => b.name)).toEqual(["broken.glb", "broken.fbx"]);
  for (const b of r) expect(b.message).not.toBe("");
}, 30_000);

test("an animated model has a play button with its space key, and a clip select of its clips", () => {
  for (const c of scenario<Clips[]>("clips")) {
    expect(c.options).toEqual(["Idle", "Walk"]);
    expect(c.cap).toBe("space");
    expect(c.keys.map(([cap]) => cap)).toContain("space");
  }
}, 30_000);

test("choosing a clip in the select switches to it", () => {
  for (const c of scenario<Clips[]>("clips")) {
    expect(c.walk).toEndWith("of 4.0 s");
    expect(c.idle).toEndWith("of 2.0 s");
  }
}, 30_000);

test("the button and space play and pause the clip", () => {
  for (const c of scenario<Clips[]>("clips")) {
    expect(c.paused[1]).toBe(c.paused[0]);
    expect({ name: c.name, clicked: c.clicked, advanced: c.advanced, spaced: c.spaced })
      .toEqual({ name: c.name, clicked: "pause", advanced: true, spaced: ["play", "pause"] });
  }
}, 30_000);

test("a click on the scrubber seeks the clip and poses the model there", () => {
  for (const c of scenario<Clips[]>("clips")) {
    for (const [seek, share] of [[c.early, 0.1], [c.late, 0.75]] as const) {
      expect(Math.abs(seek.played - share)).toBeLessThan(0.03);
      expect(Math.abs(parseFloat(seek.time) - share * 4)).toBeLessThan(0.15);
    }
    expect(c.posed).toBe(true);
  }
}, 30_000);

test("a model with one clip has a play button and no select", () => {
  expect(scenario<Single>("single")).toEqual({ play: 1, select: 0 });
}, 30_000);

test("stepping between models keeps one canvas and one webgl context, with no error", () => {
  const r = scenario<Stepped>("step");
  expect(r.seen).toHaveLength(12);
  expect(new Set(r.seen)).toEqual(new Set(["step_1.glb", "step_2.fbx", "step_3.glb"]));
  expect(r.canvases.every((n) => n === 1)).toBe(true);
  expect(r.live.every((n) => n === 1)).toBe(true);
}, 30_000);

function wantDisposed(l: Left): void {
  expect(l.path).toBe("/");
  expect(l.opened).toBeGreaterThan(0);
  expect(l.live).toBe(0);
  expect(l.canvases).toBe(0);
  expect(l.frames).toBeLessThan(5);
}

test("leaving a model's page by escape or back drops its canvas and context and stops its loop", () => {
  const r = scenario<Leaving>("leave");
  wantDisposed(r.escape);
  wantDisposed(r.back);
}, 30_000);
