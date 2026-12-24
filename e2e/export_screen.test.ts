// the export screen in a real browser (decisions/0013, 0009, docs/design.md),
// on harness.ts's served root, driven by export_screen_drive.ts at the figma
// frames' size: page "4 · screens", section export. the game select and its
// folder, a row per asset (slot, name, pack, folder field, target, plan
// mark, remove), the plan panel and export; the states a conflict, ready,
// done, the empty bag and choose a game. every export goes into a temp game
// this file makes in the harness's temp games folder. behaviour and
// structure, never pixels; a screenshot per frame, light and dark, under
// e2e/shots/ for the reviewer to set beside figma. run by just e2e.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Row } from "./export_page";
import type { Keyed, Report, Stated, States } from "./export_screen_drive";
import { drive, serve, type Served } from "./harness";

const frames = join(import.meta.dir, "shots");
// stray is a file at the gem's target that burk did not export: the conflict.
const stray = "not exported by burk";

let served: Served | null = null;

// idOf asks the server for the id of pickup.zip's Sprites/<name>.
async function idOf(name: string): Promise<string> {
  const res = await fetch(`${served?.url}/api/search?q=${encodeURIComponent(name.replace(/\.png$/, ""))}&limit=200`);
  const body = (await res.json()) as { hits: { id: string; pack: string; path: string }[] };
  const hit = body.hits.find((h) => h.pack === "assets/pickup.zip" && h.path === `Sprites/${name}`);
  if (hit === undefined) throw new Error(`no assets/pickup.zip!/Sprites/${name}`);
  return hit.id;
}

// as figma's frames: a game per mode whose assets already hold the chest,
// exported by burk, and a file burk did not export at the gem's target.
beforeAll(async () => {
  served = await serve();
  const chest = await idOf("pickup_chest.png");
  for (const game of ["light", "dark"]) {
    mkdirSync(join(served.games, game, "assets", "items"), { recursive: true });
    writeFileSync(join(served.games, game, "assets", "items", "pickup_gem_blue.png"), stray);
    served.cli(["export", game, chest, "--to", "items"]);
  }
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  mkdirSync(frames, { recursive: true });
  const report = ran.get(name) ?? drive<Report>(served, "export_screen_drive.ts", name, name, frames);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

function both(): States[] {
  const r = scenario<Stated>("states");
  return [r.light, r.dark];
}

const marks = (rows: Row[]) => rows.map((r) => [r.mark, r.markClass]);

test("the game select and its folder: the game's assets folder, the games folder while none is chosen", () => {
  for (const s of both()) {
    for (const screen of [s.empty, s.conflict, s.ready, s.done]) {
      expect(screen.path).toBe("/export");
      expect(screen.gameLabel).toBe("game");
      expect(screen.game).toBe(s.game);
      expect(screen.folder).toBe(join(served?.games ?? "", s.game, "assets"));
    }
    expect(s.choose.game).toBe("");
    expect(s.choose.folder).toBe(served?.games);
  }
}, 120_000);

test("the main panel: export the bag, and the bag's count of files", () => {
  for (const s of both()) {
    for (const screen of [s.choose, s.conflict, s.ready, s.done]) {
      expect(screen.heading).toBe("export the bag");
      expect(screen.count).toBe("3 files");
    }
    expect(s.empty.heading).toBe("export the bag");
    expect(s.empty.count).toBeNull();
  }
}, 120_000);

test("a row per asset: its slot, name, pack, folder field, target, plan mark and remove", () => {
  for (const s of both()) {
    const rows = s.ready.rows;
    expect(rows.map((r) => r.id)).toEqual([s.ids.heart, s.ids.chest, s.ids.gem]);
    expect(rows.map((r) => r.name)).toEqual(["pickup_heart.png", "pickup_chest.png", "pickup_gem_blue.png"]);
    for (const r of rows) {
      expect(r.slot).toBe(true);
      expect(r.thumb).toBe(`/thumb/${r.id}`);
      expect(r.pack).toBe("pickup");
      expect(r.folderLabel).toBe("folder");
      expect(r.markFrame).toBe(true);
      expect(r.remove).toEqual({ text: "remove", pressable: true });
    }
    expect(rows.map((r) => r.folder)).toEqual(["items", "items", "gems"]);
    expect(rows.map((r) => r.target)).toEqual(["items/pickup_heart.png", "items/pickup_chest.png", "gems/pickup_gem_blue.png"]);
    expect(marks(rows)).toEqual([["new", "new"], ["already there", "already-there"], ["new", "new"]]);
    expect(rows.map((r) => r.owner)).toEqual([null, null, null]);
  }
}, 120_000);

test("the plan panel: new, already there and conflict counted, then export; the keys esc alone", () => {
  for (const s of both()) {
    for (const screen of [s.empty, s.choose, s.conflict, s.ready, s.done]) {
      expect(screen.sideSections).toEqual(["plan", "keys"]);
      expect(screen.plan?.heading).toBe("plan");
      expect(screen.plan?.run?.text).toBe("export");
      expect(screen.plan?.run?.pressable).toBe(true);
      expect(screen.keys).toEqual([["esc", "back"]]);
    }
    expect(s.ready.plan?.facts).toEqual([["new", "2"], ["already there", "1"], ["conflict", "0"]]);
  }
}, 120_000);

test("a conflict: its mark and owner on the row, counted, export disabled, and its one line", () => {
  for (const s of both()) {
    const c = s.conflict;
    expect(marks(c.rows)).toEqual([["new", "new"], ["already there", "already-there"], ["conflict", "conflict"]]);
    expect(c.rows.map((r) => r.target)).toEqual(["items/pickup_heart.png", "items/pickup_chest.png", "items/pickup_gem_blue.png"]);
    expect(c.rows.map((r) => r.owner)).toEqual([null, null, "not exported by burk"]);
    expect(c.plan?.facts).toEqual([["new", "1"], ["already there", "1"], ["conflict", "1"]]);
    expect(c.plan?.line).toBe("a conflict stops the export: give that file another folder, or remove it.");
    expect(c.plan?.done).toBe(false);
    expect(c.plan?.run?.enabled).toBe(false);
    expect(c.plan?.run?.primary).toBe(false);
  }
}, 120_000);

test("ready: no conflict, no line, export enabled and primary", () => {
  for (const s of both()) {
    expect(s.ready.plan?.line).toBe("");
    expect(s.ready.plan?.run?.enabled).toBe(true);
    expect(s.ready.plan?.run?.primary).toBe(true);
  }
}, 120_000);

test("done: exported n files into the game, the plan now all already there", () => {
  for (const s of both()) {
    const d = s.done;
    expect(d.plan?.line).toBe(`exported 2 files into ${s.game}, listed in assets/burk.json.`);
    expect(d.plan?.done).toBe(true);
    expect(marks(d.rows)).toEqual([["already there", "already-there"], ["already there", "already-there"], ["already there", "already-there"]]);
    expect(d.plan?.facts).toEqual([["new", "0"], ["already there", "3"], ["conflict", "0"]]);
    expect(d.rows.map((r) => r.target)).toEqual(["items/pickup_heart.png", "items/pickup_chest.png", "gems/pickup_gem_blue.png"]);
  }
}, 120_000);

test("done wrote the temp game: the packs' bytes, burk.json lists them, the file burk did not export untouched", async () => {
  for (const s of both()) {
    const assets = join(served?.games ?? "", s.game, "assets");
    for (const [file, id] of [
      ["items/pickup_heart.png", s.ids.heart],
      ["items/pickup_chest.png", s.ids.chest],
      ["gems/pickup_gem_blue.png", s.ids.gem],
    ]) {
      const raw = new Uint8Array(await (await fetch(`${served?.url}/raw/${id}`)).arrayBuffer());
      expect(new Uint8Array(readFileSync(join(assets, file)))).toEqual(raw);
    }
    expect(readFileSync(join(assets, "items", "pickup_gem_blue.png"), "utf8")).toBe(stray);
    const doc = JSON.parse(readFileSync(join(assets, "burk.json"), "utf8")) as { files: { file: string }[] };
    expect(doc.files.map((f) => f.file)).toEqual(["gems/pickup_gem_blue.png", "items/pickup_chest.png", "items/pickup_heart.png"]);
  }
}, 120_000);

test("after an export is done, empty the bag: only then shown; it empties the bag, the game kept", () => {
  for (const s of both()) {
    for (const screen of [s.empty, s.choose, s.conflict, s.ready]) expect(screen.plan?.emptyBag).toBeNull();
    expect(s.done.plan?.emptyBag).toEqual({ text: "empty the bag", pressable: true });
    const e = s.emptied;
    expect(e).not.toBeNull();
    if (e === null) continue;
    expect(e.bag).toBe("0");
    expect(JSON.parse(e.selection ?? "[]")).toEqual([]);
    expect(JSON.parse(e.folders ?? "{}")).toEqual({});
    expect(e.game).toBe(s.game);
    expect(e.screen.path).toBe("/export");
    expect(e.screen.rows).toEqual([]);
    expect(e.screen.count).toBeNull();
    expect(e.screen.empty?.text.startsWith("the bag is empty")).toBe(true);
    expect(e.screen.plan?.facts).toEqual([]);
    expect(e.screen.plan?.line).toBe("");
    expect(e.screen.plan?.run?.enabled).toBe(false);
    expect(e.screen.plan?.emptyBag).toBeNull();
  }
}, 120_000);

test("the empty bag: the bag is empty, the x key; no rows, no plan counted, export disabled", () => {
  for (const s of both()) {
    const e = s.empty;
    expect(e.rows).toEqual([]);
    expect(e.empty?.text.startsWith("the bag is empty")).toBe(true);
    expect(e.empty?.keys).toEqual([["x", "put in bag"]]);
    expect(e.plan?.facts).toEqual([]);
    expect(e.plan?.line).toBe("");
    expect(e.plan?.run?.enabled).toBe(false);
    expect(e.plan?.run?.primary).toBe(false);
  }
}, 120_000);

test("choose a game: the select empty, rows with no target or mark, nothing counted, the line, export disabled", () => {
  for (const s of both()) {
    const c = s.choose;
    expect(c.game).toBe("");
    expect(c.rows.map((r) => r.id)).toEqual([s.ids.heart, s.ids.chest, s.ids.gem]);
    expect(c.rows.map((r) => [r.target, r.mark, r.markClass])).toEqual([["", "", ""], ["", "", ""], ["", "", ""]]);
    expect(c.rows.map((r) => r.folder)).toEqual(["items", "items", "items"]);
    expect(c.plan?.facts).toEqual([]);
    expect(c.plan?.line).toBe("choose a game");
    expect(c.plan?.run?.enabled).toBe(false);
    expect(c.empty).toBeNull();
  }
}, 120_000);

test("esc goes back: to the search the screen was opened from, or to / when loaded directly", () => {
  const r = scenario<Keyed>("keys");
  expect(r.keys).toEqual([["esc", "back"]]);
  expect(r.fromSearch).toBe("/?q=pickup");
  expect(r.direct).toBe("/");
}, 60_000);

// pngSize reads a png's width and height from its ihdr.
function pngSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test("light and dark: a screenshot per export frame under e2e/shots/, each mode on its tokens", () => {
  const r = scenario<Stated>("states");
  const names = ["empty bag", "choose a game", "plan with a conflict", "ready", "done"];
  expect(r.shots.map((s) => s.frame)).toEqual([
    ...names.map((n) => `burk / light / export · ${n}`),
    ...names.map((n) => `burk / dark / export · ${n}`),
  ]);
  for (const s of r.shots) {
    expect(s.file).toBe(join(frames, s.frame.replace(/ · | \/ /g, "-").replace(/ /g, "-") + ".png"));
    expect(pngSize(s.file)).toEqual([1440, 900]);
    const light = s.frame.includes("/ light /");
    // surface and bg of decisions/0013, light then dark (foundations.test.ts).
    expect({ frame: s.frame, bar: s.barBackground, body: s.bodyBackground }).toEqual({
      frame: s.frame,
      bar: light ? "rgb(247, 242, 232)" : "rgb(33, 30, 27)",
      body: light ? "rgb(235, 227, 211)" : "rgb(22, 20, 18)",
    });
  }
}, 120_000);
