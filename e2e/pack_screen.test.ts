// the pack page's tabs, heading, grid, about and keys in a real browser
// (decisions/0013, 0009, docs/design.md), on harness.ts's served root, driven
// by pack_screen_drive.ts at the figma frames' size: page "4 · screens",
// section pack. behaviour and structure, never pixels. the licence form
// and the shots are pack_licence.test.ts's. run by just e2e, which sets
// BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Keyed, Kinded, Paged, Report } from "./pack_screen_drive";
import { drive, serve, type Served } from "./harness";
import { packPage } from "./pack_page";

const townKey = "assets/town pack.zip";
const extrasKey = "assets/town pack.zip!/Extras (15ü).zip";
const kinds = ["image", "audio", "font", "model", "archive", "other"];

let served: Served | null = null;

// as figma's frame: the pack carries a tag of its own.
beforeAll(async () => {
  served = await serve();
  served.cli(["tag", townKey, "cozy"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = ran.get(name) ?? drive<Report>(served, "pack_screen_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

// sizeWant is a size as the page writes it (decisions/0016): bytes under
// 1 KB, then KB, MB, GB of 1024, one decimal under 10, whole from 10.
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

test("tabs with the pack's counts: all then each kind, counted over the pack's grid, nested packs included", () => {
  const r = scenario<Paged>("page");
  expect(r.total).toBe(6);
  expect(r.tablist).toBe(true);
  expect(r.tabs.map((t) => [t.kind, t.label, t.count])).toEqual([
    ["all", "all", String(r.total)],
    ...kinds.map((k) => [k, k, String(r.counts[k] ?? 0)]),
  ]);
  expect(r.tabs.every((t) => t.frame)).toBe(true);
  expect(r.tabs.filter((t) => t.selected === "true").map((t) => t.kind)).toEqual(["all"]);
  expect(r.tabs.filter((t) => t.on).map((t) => t.kind)).toEqual(["all"]);
}, 60_000);

test("a tab filters the pack's grid by its kind, keeps it in the url through a reload; the all tab clears it", () => {
  const r = scenario<Kinded>("kind");
  const at = r.imageURL.indexOf("?");
  expect(r.imageURL.slice(0, at)).toBe(packPage(townKey));
  expect(new URLSearchParams(r.imageURL.slice(at)).get("kind")).toBe("image");
  expect(r.image.filter((t) => t.selected === "true").map((t) => t.kind)).toEqual(["image"]);
  expect(r.image.filter((t) => t.on).map((t) => t.kind)).toEqual(["image"]);
  expect(r.image.map((t) => t.count)).toEqual(r.all.map((t) => t.count));
  expect(r.imageKinds).toEqual(["image", "image", "image"]);
  expect(r.imageHeading).toBe("3 assets");
  expect(r.reloaded.filter((t) => t.selected === "true").map((t) => t.kind)).toEqual(["image"]);
  expect(r.reloadedKinds).toEqual(["image", "image", "image"]);
  expect(r.againURL).toBe(packPage(townKey));
  expect(r.again.filter((t) => t.selected === "true").map((t) => t.kind)).toEqual(["all"]);
  expect(r.againTiles).toBe(6);
}, 60_000);

test("the heading: a jar, the pack's name, and n assets", () => {
  const r = scenario<Paged>("page");
  expect(r.heading).toEqual({ jar: true, name: r.info.name, count: "6 assets" });
}, 60_000);

test("the grid is the search of the pack alone, its nested zip's assets included", () => {
  const r = scenario<Paged>("page");
  expect(r.tiles).toEqual(r.hits);
}, 60_000);

test("the layout: the tabs over the main panel from 24 px, a 336 px side column 24 px from the edge and the bar", () => {
  const r = scenario<Paged>("page");
  expect({ x: r.sideBox.x, y: r.sideBox.y, width: r.sideBox.width }).toEqual({ x: 1440 - 24 - 336, y: 64 + 24, width: 336 });
  expect(r.tabsBox.x).toBe(24);
  expect(r.tabsBox.y).toBe(64 + 24);
  expect(r.panelBox.x).toBe(24);
  expect(r.panelBox.x + r.panelBox.width).toBe(r.sideBox.x - 24);
  expect(r.panelBox.y).toBeGreaterThan(r.tabsBox.y);
  expect(r.headings).toEqual(["about", "licence", "keys"]);
  expect(r.frames).toBe(true);
}, 60_000);

test("about: kind, size and what is inside; the pack's tags as removable marks in --accent, the add field", () => {
  const r = scenario<Paged>("page");
  expect(r.about.heading).toBe("about");
  expect(r.about.facts).toEqual([["kind", "zip"], ["size", sizeWant(r.info.size)], ["inside", "1 pack"]]);
  expect(r.about.tags.map((t) => [t.tag, t.remove, t.frame, t.color])).toEqual([["cozy", true, true, r.tokens.accent]]);
  expect(r.about.tags[0]?.text.includes("cozy")).toBe(true);
  const search = r.about.tags[0]?.search ?? "";
  expect(search.startsWith("/?")).toBe(true);
  expect(new URLSearchParams(search.slice(2)).get("tag")).toBe("cozy");
  expect(r.about.tagField).toEqual({ label: "add", cap: "enter" });
  expect(r.about.nested).toEqual([packPage(extrasKey)]);
}, 60_000);

test("about counts what is not indexed as inside, and leaves inside out when the pack holds nothing more", () => {
  const r = scenario<Paged>("page");
  expect(r.pickup.facts).toEqual([["kind", "zip"], ["size", sizeWant(r.pickupSize)], ["inside", "1 not indexed"]]);
  expect(r.sounds.facts).toEqual([["kind", "folder"], ["size", sizeWant(r.soundsSize)]]);
  expect(r.sounds.nested).toEqual([]);
}, 60_000);

test("the keys panel lists exactly the keys that work: arrows, enter, space, x and esc", () => {
  const r = scenario<Paged>("page");
  expect(r.keys).toEqual([
    ["arrows", "move"],
    ["enter", "open"],
    ["space", "play"],
    ["x", "put in bag"],
    ["esc", "back"],
  ]);
}, 60_000);

test("x puts the selected slot in the bag; escape goes back, to / when the page was loaded", () => {
  const r = scenario<Keyed>("keys");
  expect(r.before).toBe("0");
  expect(r.afterX).toBe("1");
  expect(JSON.parse(r.stored)).toEqual([r.clicked]);
  expect(r.escapeLoaded).toBe("/");
  expect(r.escapeFollowed).toBe(`/a/${r.asset}`);
}, 60_000);
