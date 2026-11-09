// the asset page in a real browser (decisions/0009), on harness.ts's served
// root, driven by asset_drive.ts. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Back, Backed, Exported, Fonted, Imaged, Inline, Played, Report, Shown, Svged, Tagged } from "./asset_drive";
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
  const report = ran.get(name) ?? drive<Report>(served, "asset_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

// scaleOf is how much s is drawn: its drawn width over its natural one,
// which its height must match.
function scaleOf(s: Shown): number {
  const k = s.width / s.naturalWidth;
  expect(Math.abs(s.height - s.naturalHeight * k) < 0.01).toBe(true);
  return k;
}

function wantNoInline(i: Inline): void {
  expect(i).toEqual({ object: 0, iframe: 0, embed: 0, svg: 0 });
}

function fact(facts: [string, string][], name: string): string | undefined {
  return facts.find(([k]) => k === name)?.[1];
}

test("an image is scaled by a whole number, pixelated, on a checkerboard", () => {
  const r = scenario<Imaged>("image");
  expect(r.door.src.startsWith("/raw/")).toBe(true);
  expect(r.door.loaded).toBe(true);
  expect([r.door.naturalWidth, r.door.naturalHeight]).toEqual([16, 16]);
  const k = scaleOf(r.door);
  expect(Number.isInteger(k)).toBe(true);
  expect(k >= 2).toBe(true);
  expect(r.door.fits).toBe(true);
  expect(r.door.rendering).toBe("pixelated");
  expect(r.door.checker).not.toBe("");
  wantNoInline(r.inline);
}, 30_000);

test("an image larger than a whole-number scale allows is drawn as it is or shrunk, never by a fraction above 1", () => {
  const r = scenario<Imaged>("image");
  expect(r.stone.src.startsWith("/raw/")).toBe(true);
  expect([r.stone.naturalWidth, r.stone.naturalHeight]).toEqual([512, 384]);
  const k = scaleOf(r.stone);
  expect(Number.isInteger(k) || k < 1).toBe(true);
  expect(r.stone.fits).toBe(true);
  expect(r.stone.rendering).toBe("pixelated");
}, 30_000);

test("an image's facts are burk info's", () => {
  const r = scenario<Imaged>("image");
  expect(r.doorFacts.map(([k]) => k)).toEqual(["id", "kind", "pack", "path", "size", "crc32", "dimensions"]);
  expect(fact(r.doorFacts, "kind")).toBe("image");
  expect(fact(r.doorFacts, "pack")).toBe("assets/kenney.zip");
  expect(fact(r.doorFacts, "path")).toBe("Sprites/door_open.png");
  expect(/^[0-9]+$/.test(fact(r.doorFacts, "size") ?? "")).toBe(true);
  expect(/^[0-9a-f]{8}$/.test(fact(r.doorFacts, "crc32") ?? "")).toBe(true);
  expect(fact(r.doorFacts, "dimensions")).toBe("16x16");
}, 30_000);

test("an svg is only ever an <img> of /raw, never inline, an <object> or an <iframe>", () => {
  const r = scenario<Svged>("svg");
  expect(r.svg.src.startsWith("/raw/")).toBe(true);
  expect(r.svg.loaded).toBe(true);
  expect(r.rawType.startsWith("image/svg+xml")).toBe(true);
  expect(Number.isInteger(scaleOf(r.svg))).toBe(true);
  expect(r.svg.checker).not.toBe("");
  wantNoInline(r.inline);
  expect(fact(r.facts, "path")).toBe("Vector/door.svg");
}, 30_000);

test("audio plays and seeks: a seek asks /raw for a range, answered 206", () => {
  const r = scenario<Played>("audio");
  expect(r.src.startsWith("/raw/")).toBe(true);
  expect(r.controls).toBe(true);
  expect(Math.round(r.duration)).toBe(600);
  expect(r.playedTo > 0).toBe(true);
  expect(r.playing).toBe(true);
  expect(Math.abs(r.seekedTo - r.target) < 1).toBe(true);
  const ranged = r.after.filter((a) => {
    const m = a.range.match(/^bytes=([0-9]+)-/);
    return m !== null && Number(m[1]) > 0;
  });
  expect(ranged.length > 0).toBe(true);
  expect(ranged.every((a) => a.status === 206)).toBe(true);
  expect(fact(r.facts, "duration")).toBe("600s");
}, 30_000);

test("a font is shown as sample text through FontFace, from /raw, at three sizes", () => {
  const r = scenario<Fonted>("font");
  expect(r.fetched.length > 0).toBe(true);
  expect(r.fetched.every((f) => f.status === 200 || f.status === 206)).toBe(true);
  expect(r.loaded.length > 0).toBe(true);
  expect(r.samples.length >= 3).toBe(true);
  for (const s of r.samples) {
    expect(r.loaded.some((family) => s.family.includes(family.replace(/^"|"$/g, "")))).toBe(true);
    // Blocky draws every glyph two ems wide: a line in it measures 2, in any fallback well under 1.
    expect(s.ratio > 1.9).toBe(true);
  }
  expect(new Set(r.samples.map((s) => s.size)).size >= 3).toBe(true);
  const all = r.samples.map((s) => s.text).join(" ");
  for (const want of ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789"]) {
    expect(all.includes(want)).toBe(true);
  }
  expect(r.facts.map(([k]) => k)).toEqual(["id", "kind", "pack", "path", "size", "crc32"]);
}, 30_000);

test("a font's sample line is editable, at each of the three sizes", () => {
  const r = scenario<Fonted>("font");
  const typed = r.edited.filter((s) => s.text === "burk sample");
  expect(typed.length >= 3).toBe(true);
  expect(new Set(typed.map((s) => s.size)).size >= 3).toBe(true);
  for (const s of typed) expect(s.ratio > 1.9).toBe(true);
}, 30_000);

test("add to export puts the asset in the session's selection, once, with a visible count", () => {
  const r = scenario<Exported>("export");
  expect(r.afterOne.includes("1")).toBe(true);
  expect(JSON.parse(r.storedOne)).toEqual([r.door]);
  expect(r.afterTwice).toBe(r.afterOne);
  expect(r.afterOther.includes("2")).toBe(true);
  expect(JSON.parse(r.storedTwo)).toEqual([r.door, r.svg]);
  expect(r.afterReload).toBe(r.afterOther);
  expect(r.onGrid).toBe(r.afterOther);
}, 30_000);

test("tags are shown and edited with PUT /api/tags as json, and the page shows the new tags", () => {
  const r = scenario<Tagged>("tags");
  expect(r.first).toEqual([]);
  expect(r.addEdit?.method).toBe("PUT");
  expect((r.addEdit?.contentType ?? "").startsWith("application/json")).toBe(true);
  expect(r.addEdit?.body).toEqual({ id: r.id, words: ["cozy", "UI"] });
  expect(r.addEdit?.status).toBe(200);
  expect([...r.added].sort()).toEqual(["cozy", "ui"]);
  expect(r.removeEdit?.method).toBe("PUT");
  expect(r.removeEdit?.body).toEqual({ id: r.id, words: ["ui"], remove: true });
  expect(r.removeEdit?.status).toBe(200);
  expect(r.removed).toEqual(["cozy"]);
  expect(r.reloaded).toEqual(["cozy"]);
}, 30_000);

test("a refused tag shows the server's error naming the word, and changes nothing", () => {
  const r = scenario<Tagged>("tags");
  expect(r.refusedEdit?.status).toBe(400);
  expect(r.refusedEdit?.body).toEqual({ id: r.id, words: ["two-words"] });
  expect(r.message.includes("two-words")).toBe(true);
  expect([...r.refused].sort()).toEqual(["cozy", "ui"]);
}, 30_000);

function wantBackWhereItWas(b: Backed): void {
  expect(b.openedPath).toBe(`/a/${b.opened}`);
  expect(b.path).toBe("/");
  expect(new URLSearchParams(b.search).get("q")).toBe("cell");
  expect(b.scrollBefore > 10_000).toBe(true);
  expect(Math.abs(b.scrollAfter - b.scrollBefore) <= 1).toBe(true);
  expect(b.inDom).toBe(true);
  expect(b.selected).toBe(b.opened);
}

test("escape goes back from the asset page to the grid, scrolled where it was, the tile selected", () => {
  wantBackWhereItWas(scenario<Back>("back").escape);
}, 30_000);

test("the browser's back returns to the grid scrolled where it was, the tile selected", () => {
  wantBackWhereItWas(scenario<Back>("back").browser);
}, 30_000);
