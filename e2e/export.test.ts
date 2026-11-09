// the export tray in a real browser (decisions/0009), on harness.ts's served
// root, driven by export_drive.ts: three assets selected (x on the grid, the
// asset page, x on a pack page's grid) and exported into a temp game, the
// config's games folder a temp folder. run by just e2e, which sets
// BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Conflicted, Report, Trayed } from "./export_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

// ran keeps each scenario's report: a scenario runs once, however many
// tests read it.
const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = ran.get(name) ?? drive<Report>(served, "export_drive.ts", name, name, served.games);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

function games(): string {
  if (served === null) throw new Error("burk serve did not start");
  return served.games;
}

// manifest is the demo game's burk.json, its files as file, pack, path.
function manifest(): string[] {
  const doc = JSON.parse(readFileSync(join(games(), "demo", "assets", "burk.json"), "utf8")) as {
    files: { file: string; pack: string; path: string }[];
  };
  return doc.files.map((f) => `${f.file} ${f.pack} ${f.path}`);
}

test("x adds the selected tile or asset, the asset page's button too, each counted in the header", () => {
  const r = scenario<Trayed>("tray");
  expect(r.counts).toEqual(["1 to export", "2 to export", "3 to export", "4 to export"]);
}, 60_000);

test("the selection survives a reload", () => {
  const r = scenario<Trayed>("tray");
  expect(r.reloaded).toBe("4 to export");
  expect(JSON.parse(r.stored)).toEqual([r.ids.door, r.ids.footstep, r.ids.rain, r.ids.cobble]);
}, 60_000);

test("the tray lists the selection in the order added, an image with its thumbnail", () => {
  const r = scenario<Trayed>("tray");
  expect(r.opened.path).toBe("/export");
  expect(r.opened.items.map((i) => i.id)).toEqual([r.ids.door, r.ids.footstep, r.ids.rain, r.ids.cobble]);
  const thumbs = Object.fromEntries(r.opened.items.map((i) => [i.id, i.thumb]));
  expect(thumbs[r.ids.door]).toBe(`/thumb/${r.ids.door}`);
  expect(thumbs[r.ids.cobble]).toBe(`/thumb/${r.ids.cobble}`);
}, 60_000);

test("the game picker lists the config's games folder, and no game is chosen until one is", () => {
  const r = scenario<Trayed>("tray");
  expect(r.opened.games).toEqual(["demo", "other"]);
  expect(r.opened.game).toBe("");
  expect(r.opened.canExport).toBe(false);
  expect(r.planned.game).toBe("demo");
}, 60_000);

test("the plan is shown before the export: each item's target path and outcome", () => {
  const r = scenario<Trayed>("tray");
  expect(r.planned.items.map((i) => [i.target, i.outcome])).toEqual([
    ["images/door_open.png", "new"],
    ["audio/footstep_grass.wav", "new"],
    ["audio/rain.wav", "new"],
    ["images/cobble.png", "new"],
  ]);
  expect(r.planned.canExport).toBe(true);
}, 60_000);

test("a dry run writes nothing: the games folder is as it was while the plan is shown", () => {
  const r = scenario<Trayed>("tray");
  expect(r.gamesAfterPlan).toEqual(["demo/", "other/"]);
}, 60_000);

test("an item is removed from the tray and the selection", () => {
  const r = scenario<Trayed>("tray");
  expect(r.removed.items.map((i) => i.id)).toEqual([r.ids.door, r.ids.footstep, r.ids.cobble]);
  expect(r.removed.count).toBe("3 to export");
}, 60_000);

test("a target folder of a reserved name or one climbing out is refused, said on the page, and blocks the export", () => {
  const r = scenario<Trayed>("tray");
  expect(r.reserved.message.includes("burk.json")).toBe(true);
  expect(r.reserved.canExport).toBe(false);
  expect(r.climbing.message.includes("../up")).toBe(true);
  expect(r.climbing.canExport).toBe(false);
}, 60_000);

test("an item's target folder is editable, and the plan follows it", () => {
  const r = scenario<Trayed>("tray");
  const footstep = r.folder.items.find((i) => i.id === r.ids.footstep);
  expect(footstep?.target).toBe("sfx/footstep_grass.wav");
  expect(footstep?.folder).toBe("sfx");
  expect(r.folder.message).toBe("");
  expect(r.folder.canExport).toBe(true);
}, 60_000);

test("a reload keeps the tray: its items, their folders and the game", () => {
  const r = scenario<Trayed>("tray");
  expect(r.reloadedTray.items.map((i) => [i.id, i.folder])).toEqual([
    [r.ids.door, ""],
    [r.ids.footstep, "sfx"],
    [r.ids.cobble, ""],
  ]);
  expect(r.reloadedTray.game).toBe("demo");
}, 60_000);

test("the export runs, says so, and the plan after it is already there", () => {
  const r = scenario<Trayed>("tray");
  expect(r.exported.message.includes("exported")).toBe(true);
  expect(r.exported.items.map((i) => i.outcome)).toEqual(["already there", "already there", "already there"]);
}, 60_000);

test("the three assets are in the temp game, their packs' bytes, and the other game is untouched", async () => {
  const r = scenario<Trayed>("tray");
  const assets = join(games(), "demo", "assets");
  for (const [file, id] of [
    ["images/door_open.png", r.ids.door],
    ["sfx/footstep_grass.wav", r.ids.footstep],
    ["images/cobble.png", r.ids.cobble],
  ]) {
    const raw = new Uint8Array(await (await fetch(`${served?.url}/raw/${id}`)).arrayBuffer());
    expect(new Uint8Array(readFileSync(join(assets, file)))).toEqual(raw);
  }
  expect(readdirSync(join(games(), "other"))).toEqual([]);
}, 60_000);

test("the manifest says so: burk.json lists each file, sorted by file, its pack and path; burk.md its table", () => {
  scenario<Trayed>("tray");
  expect(manifest()).toEqual([
    "images/cobble.png assets/town pack.zip Tiles/cobble.png",
    "images/door_open.png assets/kenney.zip Sprites/door_open.png",
    "sfx/footstep_grass.wav assets/kenney.zip Audio/footstep_grass.wav",
  ]);
  const md = readFileSync(join(games(), "demo", "assets", "burk.md"), "utf8");
  for (const file of ["images/door_open.png", "sfx/footstep_grass.wav", "images/cobble.png"]) expect(md.includes(file)).toBe(true);
}, 60_000);

test("the export went through burk export's service: burk export demo finds everything already there", () => {
  scenario<Trayed>("tray");
  const lines = (served?.cli(["export", "demo"]) ?? "").trim().split("\n");
  expect(lines.length).toBe(3);
  for (const line of lines) expect(line.startsWith("already there  ")).toBe(true);
}, 60_000);

test("a conflict is shown with its owner and blocks the export; a folder resolves it; nothing is written", () => {
  const r = scenario<Conflicted>("conflict");
  expect(r.conflict.items.map((i) => i.outcome)).toEqual([
    "new",
    "conflict, owned by assets/kenney.zip!/Sprites/roof.png",
  ]);
  expect(r.conflict.canExport).toBe(false);
  expect(r.resolved.items.map((i) => i.outcome)).toEqual(["new", "new"]);
  expect(r.resolved.canExport).toBe(true);
  expect(r.gamesAfter.filter((f) => f.startsWith("other/") && f !== "other/")).toEqual([]);
}, 60_000);
