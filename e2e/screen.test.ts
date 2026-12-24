// the search screen in a real browser (decisions/0013, 0009, docs/design.md),
// on harness.ts's served root, driven by screen_drive.ts at the figma
// frames' size. the frames are page "4 · screens", section search; what is
// checked is behaviour and structure (roles, text, the tokens used, the
// sizes 0013 names), never pixels. the shots scenario writes a screenshot
// per search frame, light and dark, under e2e/shots/ for the reviewer to
// set beside figma. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Barred, Report, Shotted, Sided, Slotted, Stated, Tabbed, Keyed } from "./screen_drive";
import { drive, serve, type Served } from "./harness";

const frames = join(import.meta.dir, "shots");
const kinds = ["image", "audio", "font", "model", "archive", "other"];

let served: Served | null = null;

// the pickup pack is tagged collectible, as figma's results frame filters
// by it; kenney's licence is confirmed with the label CC0, pickup's is not.
beforeAll(async () => {
  served = await serve();
  served.cli(["tag", "assets/pickup.zip", "collectible"]);
  served.cli(["licence", "assets/kenney.zip", "--file", "License.txt", "--label", "CC0"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  mkdirSync(frames, { recursive: true });
  const report = ran.get(name) ?? drive<Report>(served, "screen_drive.ts", name, name, frames);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

// indexed is what the bar counts: /api/packs's assets summed, and its packs.
async function indexed(): Promise<{ assets: number; packs: number }> {
  const packs = (await (await fetch(`${served?.url}/api/packs`)).json()) as { assets: number }[];
  return { assets: packs.reduce((n, p) => n + p.assets, 0), packs: packs.length };
}

// numberText is how the bar writes a number: 118,037.
function numberText(n: number): string {
  return n.toLocaleString("en-US");
}

test("the bar on every screen: logo, find with its / key, the pack select, coins, jars and the bag", async () => {
  const r = scenario<Barred>("bar");
  const { assets, packs } = await indexed();
  expect(assets > 10_000).toBe(true);
  expect(r.bars.map((b) => b.path)).toEqual(["/", `/a/${r.bag[0]}`, `/p/${encodeURIComponent("assets/pickup.zip")}`, "/export"]);
  for (const b of r.bars) {
    expect({ path: b.path, logo: b.logo, fields: b.fields, key: b.findKeycap, find: b.searchInField, pack: b.packInField, first: b.packFirst })
      .toEqual({ path: b.path, logo: "burk", fields: ["find", "pack"], key: "/", find: true, pack: true, first: "all packs" });
    expect({ path: b.path, counters: b.counters }).toEqual({
      path: b.path,
      counters: {
        assets: { n: numberText(assets), label: "assets", href: "" },
        packs: { n: numberText(packs), label: "packs", href: "" },
        shortlists: { n: "0", label: "shortlists", href: "/shortlists" },

        bag: { n: "2", label: "in bag", href: "/export" },
      },
    });
  }
}, 60_000);

test("the bar is 64 px across the top, on --surface over a 2 px --edge", () => {
  const r = scenario<Barred>("bar");
  for (const b of r.bars) {
    expect({ path: b.path, box: b.box, background: b.background, border: b.borderBottom })
      .toEqual({ path: b.path, box: { x: 0, y: 0, width: 1440, height: 64 }, background: r.tokens.surface, border: `2px ${r.tokens.edge}` });
  }
}, 60_000);

test("kind tabs replace the chips: all then each kind, each with its count from the search's counts", async () => {
  const r = scenario<Tabbed>("tabs");
  const body = (await (await fetch(`${served?.url}/api/search?q=pickup`)).json()) as { total: number; counts: Record<string, number> };
  expect(body.total).toBe(10);
  expect(r.inTablist).toBe(true);
  expect(r.all.map((t) => [t.kind, t.label, t.count])).toEqual([
    ["all", "all", "10"],
    ...kinds.map((k) => [k, k, String(body.counts[k])]),
  ]);
  expect(r.all.map((t) => t.role)).toEqual(r.all.map(() => "tab"));
  expect(r.all.every((t) => t.frame)).toBe(true);
  expect(r.heading).toBe("10 found");
}, 60_000);

test("the active tab is selected and joined to the panel on --surface; the others sit on --tile", () => {
  const r = scenario<Tabbed>("tabs");
  const active = (tabs: Tabbed["all"]) => tabs.filter((t) => t.selected === "true").map((t) => t.kind);
  expect(active(r.all)).toEqual(["all"]);
  expect(r.all.filter((t) => t.on).map((t) => t.kind)).toEqual(["all"]);
  expect(r.all.filter((t) => t.selected !== "true").every((t) => t.selected === "false")).toBe(true);
  expect(r.all.find((t) => t.on)?.background).toBe(r.tokens.surface);
  expect(r.all.filter((t) => !t.on).every((t) => t.background === r.tokens.tile)).toBe(true);
}, 60_000);

test("a tab filters by its kind, keeps it in the url and every count; the all tab clears it", () => {
  const r = scenario<Tabbed>("tabs");
  expect(new URLSearchParams(r.imageURL).get("kind")).toBe("image");
  expect(new URLSearchParams(r.imageURL).get("q")).toBe("pickup");
  expect(r.image.filter((t) => t.selected === "true").map((t) => t.kind)).toEqual(["image"]);
  expect(r.image.filter((t) => t.on).map((t) => t.kind)).toEqual(["image"]);
  expect(r.image.map((t) => t.count)).toEqual(r.all.map((t) => t.count));
  expect(r.imageHeading).toBe("4 found");
  expect(r.imageKinds).toEqual(["image", "image", "image", "image"]);
  expect(new URLSearchParams(r.againURL).get("kind")).toBeNull();
  expect(r.again.filter((t) => t.selected === "true").map((t) => t.kind)).toEqual(["all"]);
}, 60_000);

test("the tag filter is a removable mark in --accent beside the heading; a click removes it", () => {
  const r = scenario<Tabbed>("tabs");
  expect(r.mark).toHaveLength(1);
  const [m] = r.mark;
  expect({ tag: m.tag, inHeader: m.inHeader, inPanel: m.inPanel, color: m.color, frame: m.frame })
    .toEqual({ tag: "collectible", inHeader: false, inPanel: true, color: r.tokens.accent, frame: true });
  expect(m.text.includes("collectible")).toBe(true);
  expect(r.markHeading).toBe("10 found");
  expect(new URLSearchParams(r.clearedURL).has("tag")).toBe(false);
  expect(new URLSearchParams(r.clearedURL).get("q")).toBe("pickup");
  expect(r.clearedMarks).toBe(0);
}, 60_000);

test("slots per decisions/0013: a 128 px framed face, a 24 px name in karla 11 --muted, 16 px apart", () => {
  const r = scenario<Slotted>("slots");
  expect(r.slots).toHaveLength(10);
  for (const s of r.slots) {
    expect({ name: s.name, tile: [s.tile.width, s.tile.height], face: [s.faceBox.width, s.faceBox.height], top: s.faceBox.y - s.tile.y })
      .toEqual({ name: s.name, tile: [128, 152], face: [128, 128], top: 0 });
    expect({ name: s.name, nameTop: s.nameBox.y - s.tile.y, nameHeight: s.nameBox.height, color: s.nameColor, font: s.nameFont, frame: s.faceFrame })
      .toEqual({ name: s.name, nameTop: 128, nameHeight: 24, color: r.tokens.muted, font: "Karla 11px", frame: true });
  }
  const xs = [...new Set(r.slots.map((s) => s.tile.x))].sort((a, b) => a - b);
  const ys = [...new Set(r.slots.map((s) => s.tile.y))].sort((a, b) => a - b);
  expect(xs).toHaveLength(7);
  expect(xs.slice(1).map((x, i) => x - xs[i])).toEqual([144, 144, 144, 144, 144, 144]);
  expect(ys).toHaveLength(2);
  expect(ys[1] - ys[0]).toBe(168);
}, 60_000);

test("a slot's face per kind: an image pixelated from /thumb, audio its length, a font Aa, a file its extension", () => {
  const r = scenario<Slotted>("slots");
  const by = (name: string) => {
    const s = r.slots.find((x) => x.name === name);
    if (s === undefined) throw new Error(`no slot ${name}`);
    return s;
  };
  for (const name of ["pickup_coin.png", "pickup_heart.png", "pickup_gem_blue.png", "pickup_chest.png"]) {
    const s = by(name);
    expect({ name, img: s.img, rendering: s.rendering }).toEqual({ name, img: `/thumb/${s.id}`, rendering: "pixelated" });
  }
  expect(by("pickup_coin_01.ogg").face.includes("0.4 s")).toBe(true);
  expect(by("pickup_coin_01.ogg").img).toBe("");
  expect(by("pickup_pixel.ttf").face).toBe("Aa");
  expect(by("pickup_crate.glb").face).toBe(".glb");
  expect(by("pickup_extra.unitypackage").face).toBe(".unitypackage");
  expect(by("pickup_sfx.flp").face).toBe(".flp");
  expect(by("License.txt").face).toBe(".txt");
}, 60_000);

test("a click selects a slot: its face framed .selected in --accent, that slot only", () => {
  const r = scenario<Slotted>("slots");
  const gem = r.slots.find((s) => s.name === "pickup_gem_blue.png")?.id ?? "";
  expect(r.clickedSelected).toEqual([gem]);
  expect(r.selectedTile).toEqual([gem]);
  expect(r.selectedEdge).toBe(r.tokens.accent);
}, 60_000);

test("a slot in the bag carries the bag's mark", () => {
  const r = scenario<Slotted>("slots");
  const gem = r.slots.find((s) => s.name === "pickup_gem_blue.png")?.id ?? "";
  expect(r.inBagBefore).toEqual([]);
  expect(r.inBag).toEqual([gem]);
  expect(r.bagMark).toBe(true);
}, 60_000);

test("the layout: the 64 px bar, the main panel from 24 px, a 336 px side column 24 px from the edge", () => {
  const r = scenario<Sided>("side");
  expect(r.barBox.height).toBe(64);
  expect(r.before.box.width).toBe(336);
  expect(r.before.box.x + r.before.box.width).toBe(r.viewport.width - 24);
  expect(r.before.box.y).toBe(64 + 24);
  expect(r.panelBox.x).toBe(24);
  expect(r.panelBox.x + r.panelBox.width).toBe(r.before.box.x - 24);
  expect(r.before.frames).toBe(true);
}, 60_000);

test("the side with nothing selected: the bag, empty, and the keys", () => {
  const r = scenario<Sided>("side");
  expect(r.before.headings).toEqual(["bag", "keys"]);
  expect(r.before.chosen).toBeNull();
  expect(r.before.bagCount).toBe("0");
  expect(r.before.bagSlots).toBe(10);
  expect(r.before.bagIDs).toEqual([]);
}, 60_000);

test("the side's selected asset: its name, kind with dimensions or duration, pack, licence; open and put in bag", () => {
  const r = scenario<Sided>("side");
  expect(r.gem.headings).toEqual(["pickup_gem_blue.png", "bag", "keys"]);
  const c = r.gem.chosen;
  expect(c).not.toBeNull();
  expect(c?.id).toBe(r.ids.gem);
  expect(c?.terms).toEqual(["kind", "pack", "licence"]);
  expect(c?.facts).toEqual(["image · 11 × 9", "pickup", "not confirmed"]);
  expect(c?.open.startsWith("open")).toBe(true);
  expect(c?.openCap).toBe("enter");
  expect(c?.put.startsWith("put in bag")).toBe(true);
  expect(c?.putCap).toBe("x");
  expect(c?.pressable).toBe(true);
  expect(r.ogg.chosen?.facts).toEqual(["audio · 0.4 s", "pickup", "not confirmed"]);
  expect(r.door.chosen?.facts).toEqual(["image · 16 × 16", "kenney", "CC0"]);
  expect(r.openPath).toBe(`/a/${r.ids.gem}`);
}, 60_000);

test("the bag: its slots in the order put in, an image's thumbnail, its count, and export to a game", () => {
  const r = scenario<Sided>("side");
  expect(r.put.bagIDs).toEqual([r.ids.ogg]);
  expect(r.put.bagCount).toBe("1");
  expect(r.barBag).toBe("1");
  expect(r.three.bagIDs).toEqual([r.ids.ogg, r.ids.gem, r.ids.coin]);
  expect(r.three.bagImgs).toEqual(["", `/thumb/${r.ids.gem}`, `/thumb/${r.ids.coin}`]);
  expect(r.three.bagCount).toBe("3");
  expect(r.three.bagSlots).toBe(10);
  expect(r.before.exportText).toBe("export to a game");
  expect(r.before.exportBackground).toBe(r.tokens.accent);
  expect(r.before.exportColor).toBe(r.tokens["on-accent"]);
  expect(r.exportPath).toBe("/export");
}, 60_000);

test("the keys panel lists exactly the keys that work: / find, arrows, enter, space, x; the same on the start's grid", () => {
  const r = scenario<Keyed>("keys");
  expect(r.keys).toEqual([
    ["/", "find"],
    ["arrows", "move"],
    ["enter", "open"],
    ["space", "play"],
    ["x", "put in bag"],
  ]);
  expect(r.startKeys).toEqual(r.keys);
  expect(r.slashFocused).toBe(true);
}, 60_000);

test("space plays the selected audio slot, and does not scroll the grid", () => {
  const r = scenario<Keyed>("keys");
  expect(r.playing).toBe(true);
  expect(r.scrolled).toBe(0);
}, 60_000);

// apiSearch is GET /api/search?<params> on the served root.
async function apiSearch(params: string): Promise<{ total: number; counts: Record<string, number>; hits: { id: string; pack: string; path: string }[] }> {
  const res = await fetch(`${served?.url}/api/search?${params}`);
  expect(res.status).toBe(200);
  return (await res.json()) as { total: number; counts: Record<string, number>; hits: { id: string; pack: string; path: string }[] };
}

// idAt is the id of the asset at path in pack, found by words.
async function idAt(words: string, pack: string, path: string): Promise<string> {
  const hit = (await apiSearch(`q=${encodeURIComponent(words)}&limit=200`)).hits.find((h) => h.pack === pack && h.path === path);
  expect(hit).toBeDefined();
  return hit?.id ?? "";
}

test("the start screen is the grid of every asset under the kind tabs, by pack then path: n assets", async () => {
  const r = scenario<Stated>("states");
  const { assets } = await indexed();
  const every = await apiSearch("q=&limit=1");
  expect(every.total).toBe(assets);
  expect(r.start.tabs).toEqual([`all ${numberText(assets)}`, ...kinds.map((k) => `${k} ${numberText(every.counts[k] ?? 0)}`)]);
  expect(r.start.selected).toEqual(["all"]);
  expect(r.start.heading).toBe(`${numberText(assets)} assets`);
  expect(r.start.tiles > 0).toBe(true);
  // assets/grid.zip is the first pack by key: its first path leads.
  expect(r.start.first).toBe(await idAt("cell_00000", "assets/grid.zip", "Cells/cell_00000.png"));
  expect(r.start.old).toBe(0);
  expect(r.start.headings).toEqual(["bag", "keys"]);
  expect(r.start.keys).toEqual([
    ["/", "find"],
    ["arrows", "move"],
    ["enter", "open"],
    ["space", "play"],
    ["x", "put in bag"],
  ]);
}, 60_000);

test("a kind tab on the start screen shows every asset of that kind", async () => {
  const r = scenario<Stated>("states");
  const audio = await apiSearch("q=&kind=audio&limit=1");
  const params = new URLSearchParams(r.audio.search);
  expect({ q: params.get("q") ?? "", kind: params.get("kind") }).toEqual({ q: "", kind: "audio" });
  expect(r.audio.heading).toBe(`${numberText(audio.total)} assets`);
  expect(r.audio.kinds).toEqual(["audio"]);
  expect(r.audio.first).toBe(await idAt("cell_08000", "assets/grid.zip", "Cells/cell_08000.wav"));
}, 60_000);

test("the pack select alone shows that pack's assets: n assets, its tabs", async () => {
  const r = scenario<Stated>("states");
  const pickup = await apiSearch(`pack=${encodeURIComponent("assets/pickup.zip")}&limit=200`);
  const params = new URLSearchParams(r.pack.search);
  expect({ q: params.get("q") ?? "", pack: params.get("pack") }).toEqual({ q: "", pack: "assets/pickup.zip" });
  expect(r.pack.heading).toBe("10 assets");
  expect(r.pack.ids).toEqual(pickup.hits.map((h) => h.id).sort());
  expect(r.pack.tabs).toEqual(["all 10", ...kinds.map((k) => `${k} ${pickup.counts[k] ?? 0}`)]);
}, 60_000);

test("nothing found: every tab 0, 0 found, nothing matches the words", () => {
  const r = scenario<Stated>("states");
  expect(r.nothing.tabs).toEqual(["all 0", ...kinds.map((k) => `${k} 0`)]);
  expect(r.nothing.heading).toBe("0 found");
  expect(r.nothing.text).toBe("nothing matches “zzzz”");
  expect(r.nothing.tiles).toBe(0);
  expect(r.nothing.keys).toEqual([["/", "find"]]);
}, 60_000);

// pngSize reads a png's width and height from its ihdr.
function pngSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test("light and dark: a screenshot per search frame under e2e/shots/, each mode on its tokens", () => {
  const r = scenario<Shotted>("shots");
  const names = ["results", "one kind", "start", "nothing found"];
  expect(r.shots.map((s) => s.frame)).toEqual([
    ...names.map((n) => `burk / light / search · ${n}`),
    ...names.map((n) => `burk / dark / search · ${n}`),
  ]);
  for (const s of r.shots) {
    expect(s.file.startsWith(frames)).toBe(true);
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
