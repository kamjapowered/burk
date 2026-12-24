// the asset page's side column in a real browser (decisions/0013, 0009,
// docs/design.md), on harness.ts's served root, driven by
// asset_side_drive.ts at the figma frames' size: page "4 · screens",
// section asset. the pack with its facts, put in bag, open pack, the tags,
// the keys; behaviour and structure, never pixels. the shots scenario
// writes a screenshot per asset frame, light and dark, under e2e/shots/ for
// the reviewer to set beside figma. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Copy, Report as CopyReport } from "./asset_copy_drive";
import type { Bagged, Packed, Report, Shotted, Side } from "./asset_side_drive";
import { drive, serve, type Served } from "./harness";

const frames = join(import.meta.dir, "shots");
const pickup = "assets/pickup.zip";

let served: Served | null = null;

// as figma's image frame: the pickup pack tagged collectible, the gem ui.
beforeAll(async () => {
  served = await serve();
  const res = await fetch(`${served.url}/api/search?q=pickup_gem_blue`);
  const gem = ((await res.json()) as { hits: { id: string; path: string }[] }).hits.find((h) => h.path === "Sprites/pickup_gem_blue.png");
  if (gem === undefined) throw new Error("no pickup_gem_blue.png in gen's root");
  served.cli(["tag", pickup, "collectible"]);
  served.cli(["tag", gem.id, "ui"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  mkdirSync(frames, { recursive: true });
  const report = ran.get(name) ?? drive<Report>(served, "asset_side_drive.ts", name, name, frames);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

// sizeWant is a size as the side writes it: bytes under 1 KB ("412 B"),
// then KB, MB, GB of 1024, one decimal under 10 ("6.2 KB"), whole from 10
// ("18 KB").
function sizeWant(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  let n = bytes / 1024;
  let unit = "KB";
  for (const next of ["MB", "GB"]) {
    if (n < 1024) break;
    n /= 1024;
    unit = next;
  }
  return n < 10 ? `${n.toFixed(1)} ${unit}` : `${Math.round(n)} ${unit}`;
}

const bagKeys: [string, string][] = [["x", "put in bag"], ["esc", "back"]];

test("the side column: 336 px, 24 px from the window's right edge and from the bar, framed sections", () => {
  const r = scenario<Packed>("pack");
  for (const s of [r.gem, r.wav, r.font, r.glb, r.pkg]) {
    expect({ path: s.path, x: s.box.x, y: s.box.y, width: s.box.width, frames: s.frames })
      .toEqual({ path: s.path, x: 1440 - 24 - 336, y: 64 + 24, width: 336, frames: true });
  }
}, 60_000);

test("the side: the pack, the tags, the keys; the pack's heading its name beside a jar", () => {
  const r = scenario<Packed>("pack");
  expect(r.gem.headings).toEqual([r.names[pickup], "tags", "keys"]);
  expect(r.gem.jar).toBe(true);
  expect(r.wav.headings).toEqual([r.names["assets/sounds"], "tags", "keys"]);
  expect(r.font.headings).toEqual([r.names[pickup], "tags", "keys"]);
  expect(r.glb.headings).toEqual([r.names[pickup], "tags", "keys"]);
}, 60_000);

test("the pack's facts: path, kind with its extension, size, dimensions or duration, id", () => {
  const r = scenario<Packed>("pack");
  expect(r.gem.terms).toEqual(["path", "kind", "size", "dimensions", "id"]);
  expect(r.gem.facts).toEqual(["Sprites/pickup_gem_blue.png", "image · png", sizeWant(r.sizes.gem), "11 × 9", r.ids.gem]);
  expect(r.wav.terms).toEqual(["path", "kind", "size", "duration", "id"]);
  expect(r.wav.facts).toEqual(["rain.wav", "audio · wav", "16 KB", "1.0 s", r.ids.wav]);
  expect(r.font.terms).toEqual(["path", "kind", "size", "id"]);
  expect(r.font.facts).toEqual(["Fonts/pickup_pixel.ttf", "font · ttf", sizeWant(r.sizes.font), r.ids.font]);
  expect(r.glb.facts).toEqual(["Models/pickup_crate.glb", "model · glb", sizeWant(r.sizes.glb), r.ids.glb]);
  expect(r.pkg.facts).toEqual(["pickup_extra.unitypackage", "archive · unitypackage", sizeWant(r.sizes.pkg), r.ids.pkg]);
}, 60_000);

test("put in bag is the primary button, with its x key; open pack the other, a link to the pack's page", () => {
  const r = scenario<Packed>("pack");
  for (const s of [r.gem, r.wav, r.font, r.glb]) {
    expect(s.put).not.toBeNull();
    expect({ path: s.path, put: s.put?.text.startsWith("put in bag"), cap: s.put?.cap, pressable: s.put?.pressable, primary: s.put?.primary })
      .toEqual({ path: s.path, put: true, cap: "x", pressable: true, primary: true });
    expect({ path: s.path, background: s.put?.background, color: s.put?.color })
      .toEqual({ path: s.path, background: r.tokens.accent, color: r.tokens["on-accent"] });
  }
  for (const s of [r.gem, r.wav, r.font, r.glb, r.pkg]) {
    const pack = s === r.wav ? "assets/sounds" : pickup;
    expect({ path: s.path, open: s.open }).toEqual({ path: s.path, open: { text: "open pack", href: `/p/${encodeURIComponent(pack)}`, pressable: true } });
  }
}, 60_000);

test("put in bag puts the asset in the bag once, and the bar counts it; a second press takes it out", () => {
  const r = scenario<Bagged>("bag");
  expect(r.before).toBe("0");
  expect(r.once).toBe("1");
  expect(JSON.parse(r.stored)).toEqual([r.gem]);
  expect(r.twice).toBe("0");
}, 60_000);

test("open pack opens the asset's pack's page", () => {
  const r = scenario<Bagged>("bag");
  expect(r.openPath).toBe(`/p/${encodeURIComponent(pickup)}`);
}, 60_000);

test("the tags: a mark in --accent each, the asset's own removable, a pack's not; the add field with its enter key", () => {
  const r = scenario<Packed>("pack");
  const tags = [...r.gem.tags].sort((a, b) => a.tag.localeCompare(b.tag));
  expect(tags.map((t) => [t.tag, t.remove, t.frame])).toEqual([
    ["collectible", false, true],
    ["ui", true, true],
  ]);
  for (const t of tags) {
    expect(t.text.includes(t.tag)).toBe(true);
    expect(t.color).toBe(r.tokens.accent);
  }
  expect(r.gem.tagField).toEqual({ label: "add", input: true, cap: "enter" });
  expect(r.font.tagField).toEqual({ label: "add", input: true, cap: "enter" });
}, 60_000);

test("the keys panel lists exactly the keys that work: x and esc; space too for a sound", () => {
  const r = scenario<Packed>("pack");
  expect(r.gem.keys).toEqual(bagKeys);
  expect(r.font.keys).toEqual(bagKeys);
  expect(r.glb.keys).toEqual(bagKeys);
  expect(r.wav.keys).toEqual([["space", "play"], ...bagKeys]);
}, 60_000);

test("a file not indexed has no put in bag, no tags, only esc in its keys, and x does nothing", () => {
  const p = scenario<Packed>("pack");
  const s: Side = p.pkg;
  expect(s.headings).toEqual([p.names[pickup], "keys"]);
  expect(s.put).toBeNull();
  expect(s.tagField).toBeNull();
  expect(s.tags).toEqual([]);
  expect(s.keys).toEqual([["esc", "back"]]);
  const b = scenario<Bagged>("bag");
  expect(b.pkgBefore).toBe("1");
  expect(b.pkgAfterX).toBe("1");
  expect(b.pkgStored).toBe(b.stored);
}, 60_000);

let copied: Copy | null = null;

function copy(): Copy {
  if (served === null) throw new Error("burk serve did not start");
  copied ??= drive<CopyReport>(served, "asset_copy_drive.ts", "copy").result;
  expect(copied).not.toBeNull();
  return copied as Copy;
}

// the line an agent runs: the chosen game (burk.game), or <game> while none
// is; --to <folder> for a kind with no folder of its own.
test("the asset page copies its id and its burk export line for an agent", () => {
  const r = copy();
  expect(r.idControl).toEqual({ text: "copy id", pressable: true, afterFacts: true });
  expect(r.exportControl).toEqual({ text: "copy export", pressable: true, afterFacts: true });
  expect(r.id).toEqual({ pressed: "copied", clipboard: r.ids.gem, later: "copy id" });
  expect(r.noGame).toEqual({ pressed: "copied", clipboard: `burk export <game> ${r.ids.gem}`, later: "copy export" });
  expect(r.demo).toEqual({ pressed: "copied", clipboard: `burk export demo ${r.ids.gem}`, later: "copy export" });
  expect(r.wav?.clipboard).toBe(`burk export demo ${r.ids.wav}`);
  expect(r.flp?.clipboard).toBe(`burk export demo ${r.ids.flp} --to <folder>`);
  expect(r.pkgId).toEqual({ text: "copy id", pressable: true, afterFacts: true });
  expect(r.pkgExport).toBeNull();
}, 60_000);

test("the copied export line runs: burk exports the asset into the temp game demo", async () => {
  const r = copy();
  if (served === null) throw new Error("burk serve did not start");
  const s = served;
  for (const [line, id, file] of [
    [r.demo?.clipboard ?? "", r.ids.gem, "images/pickup_gem_blue.png"],
    [r.wav?.clipboard ?? "", r.ids.wav, "audio/rain.wav"],
  ]) {
    const [cmd, ...args] = line.split(" ");
    expect(cmd).toBe("burk");
    expect(args[1]).toBe("demo");
    s.cli(args);
    const got = join(s.games, "demo", "assets", file);
    expect(existsSync(got)).toBe(true);
    const raw = new Uint8Array(await (await fetch(`${s.url}/raw/${id}`)).arrayBuffer());
    expect(new Uint8Array(readFileSync(got))).toEqual(raw);
  }
}, 60_000);

// pngSize reads a png's width and height from its ihdr.
function pngSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test("light and dark: a screenshot per asset frame under e2e/shots/, each mode on its tokens", () => {
  const r = scenario<Shotted>("shots");
  const names = ["image", "audio", "font", "model", "other", "not indexed"];
  expect(r.shots.map((s) => s.frame)).toEqual([
    ...names.map((n) => `burk / light / asset · ${n}`),
    ...names.map((n) => `burk / dark / asset · ${n}`),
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
}, 90_000);
