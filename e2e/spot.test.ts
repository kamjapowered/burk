// the grid keeps its place (decisions/0021), on harness.ts's served root (gen's
// grid.zip: 8,000 png, 1,500 wav, 500 ttf), driven by spot_drive.ts: each
// tab keeps its spot (scroll and selection) while the query is the same, a
// tab switch carries the selected asset when the new tab holds it, and back
// from an asset puts the focus on its slot. behaviour, never pixels. run by
// just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Carried, Packed, Report, Spot, Tabbed } from "./spot_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = ran.get(name) ?? drive<Report>(served, "spot_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

const kindOf = (s: Spot) => new URLSearchParams(s.url.slice(s.url.indexOf("?"))).get("kind") ?? "";

// kept says the spot s is the one left: scrolled to scroll, id selected and
// in view (none when id is ""), the chosen panel showing it on the search.
function kept(s: Spot, scroll: number, id: string, search = true): void {
  expect(Math.round(s.scroll)).toBe(Math.round(scroll));
  carried(s, id, search);
}

// carried says id is selected in s and in view, or nothing is when id is "".
function carried(s: Spot, id: string, search = true): void {
  expect(s.selected).toEqual(id === "" ? [] : [id]);
  if (id !== "") expect(s.inView).toBe(true);
  if (search) expect(s.chosen).toBe(id);
}

test("a tab first shown starts at the top with nothing selected, the selection left lacking in it", () => {
  const r = scenario<Tabbed>("tabs");
  expect(r.all.scroll > 1_000).toBe(true);
  expect(kindOf(r.audioFresh)).toBe("audio");
  kept(r.audioFresh, 0, "");
}, 120_000);

test("each tab keeps its scroll and selection while the query is the same: all → audio → all", () => {
  const r = scenario<Tabbed>("tabs");
  expect(r.allAgain.url).toBe("/?q=cell");
  kept(r.allAgain, r.all.scroll, r.image);
}, 120_000);

test("each tab keeps its scroll and selection while the query is the same: audio → image → audio", () => {
  const r = scenario<Tabbed>("tabs");
  expect(r.audioScroll > 0).toBe(true);
  kept(r.audioAgain, r.audioScroll, "");
  expect(kindOf(r.audioKept)).toBe("audio");
  kept(r.audioKept, r.audio.scroll, r.sound);
  // the sound is not an image: image shows its own spot meanwhile.
  kept(r.imageKept, r.imageCarried.scroll, r.image);
}, 120_000);

test("the browser's back and forward between tabs restore each tab's spot", () => {
  const r = scenario<Tabbed>("tabs");
  expect(kindOf(r.back)).toBe("audio");
  kept(r.back, r.audioScroll, "");
  expect(r.forward.url).toBe("/?q=cell");
  kept(r.forward, r.all.scroll, r.image);
}, 120_000);

test("switching tabs keeps the selected asset selected and in view when the new tab holds it: all → image", () => {
  const r = scenario<Tabbed>("tabs");
  expect(kindOf(r.imageCarried)).toBe("image");
  carried(r.imageCarried, r.image);
}, 120_000);

test("a selected wav deep in all is selected and in view on the audio tab, past its first page", () => {
  const r = scenario<Carried>("carry");
  expect(r.all.index).toBe(8_500);
  expect(r.all.selected).toEqual([r.wav]);
  expect(kindOf(r.audio)).toBe("audio");
  carried(r.audio, r.wav);
  expect(r.audio.index).toBe(500);
}, 120_000);

test("a selection in audio is kept going to all: selected and in view there, its pages fetched up to it", () => {
  const r = scenario<Carried>("carry");
  expect(r.arrowed.index).toBe(501);
  expect(r.next).not.toBe(r.wav);
  expect(r.allAgain.url).toBe("/?q=cell");
  carried(r.allAgain, r.next);
  expect(r.allAgain.index).toBe(8_501);
}, 120_000);

test("back from an asset returns the focus to its slot, selected and in view, and arrows go on from it", () => {
  const r = scenario<Tabbed>("tabs");
  expect(kindOf(r.fromAsset)).toBe("audio");
  kept(r.fromAsset, r.audio.scroll, r.sound);
  expect(r.fromAsset.focused).toBe(r.sound);
  expect(r.arrowed.index).toBe(r.fromAsset.index + 1);
}, 120_000);

test("a fresh query starts at the top with nothing selected, and its tabs forget the old query's spots", () => {
  const r = scenario<Tabbed>("tabs");
  expect(new URLSearchParams(r.wav.url.slice(2)).get("q")).toBe("wav");
  kept(r.wav, 0, "");
  kept(r.wavAll, 0, "");
  expect(r.cell.url).toBe("/?q=cell");
  kept(r.cell, 0, "");
}, 120_000);

test("the pack page: each tab keeps its spot, a switch carries the selection", () => {
  const r = scenario<Packed>("pack");
  expect(r.all.scroll > 1_000).toBe(true);
  kept(r.audioFresh, 0, "", false);
  kept(r.allAgain, r.all.scroll, r.image, false);
  expect(kindOf(r.imageCarried)).toBe("image");
  carried(r.imageCarried, r.image, false);
}, 120_000);

test("the pack page: back from an asset returns the focus to its slot, and arrows go on from it", () => {
  const r = scenario<Packed>("pack");
  expect(kindOf(r.fromAsset)).toBe("image");
  kept(r.fromAsset, r.imageCarried.scroll, r.image, false);
  expect(r.fromAsset.focused).toBe(r.image);
  expect(r.arrowed.index).toBe(r.fromAsset.index + 1);
}, 120_000);
