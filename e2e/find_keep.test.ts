// what search as you type keeps, on harness.ts's served root, driven by
// find_keep_drive.ts: the keys typed are find's, the focus and the caret
// stay; the kind tab and the tag are kept; the pack select applies at once
// and keeps the words typed; a new query starts at the top with nothing
// selected (decisions/0021). behaviour, never pixels. run by just e2e,
// which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Focused, Freshed, Kinded, Packed, Report, Tagged } from "./find_keep_drive";
import { FOLLOW } from "./find_page";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

// the pickup pack is tagged collectible, for the tag mark.
beforeAll(async () => {
  served = await serve();
  served.cli(["tag", "assets/pickup.zip", "collectible"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = ran.get(name) ?? drive<Report>(served, "find_keep_drive.ts", `find-keep-${name}`, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

const params = (u: string) => new URLSearchParams(u.slice(u.indexOf("?")));

test("arrows typed in find are the field's: the grid's selection stays", () => {
  const r = scenario<Focused>("focus");
  expect(r.picked.selected.length).toBe(1);
  expect(r.arrowed.selected).toEqual(r.picked.selected);
  expect(r.arrowed.focused).toBe(true);
}, 120_000);

test("a landed search keeps the focus in find and its caret where it was", () => {
  const r = scenario<Focused>("focus");
  expect(r.landed.url).toBe("/?q=pickups");
  expect(r.landed.focused).toBe(true);
  expect(r.landed.caret).toBe(7);
  expect(r.after.url).toBe("/?q=pickupxs");
  expect(r.after.value).toBe("pickupxs");
  expect(r.after.caret).toBe(7);
  expect(r.after.focused).toBe(true);
}, 120_000);

test("x typed in find is a letter, not the bag's key", () => {
  const r = scenario<Focused>("focus");
  expect(r.after.bag).toBe(r.picked.bag);
}, 120_000);

test("typing keeps the active kind tab", () => {
  const r = scenario<Kinded>("kind");
  expect(r.ms).toBeGreaterThanOrEqual(0);
  expect(r.ms).toBeLessThan(FOLLOW);
  expect(r.after.url).toBe("/?q=door&kind=image");
  expect(r.after.tab).toBe("image");
  expect(r.after.tiles).toBeGreaterThan(0);
  expect(r.after.kinds).toEqual(["image"]);
}, 120_000);

test("the pack select applies on change, no enter, and keeps the words typed", () => {
  const r = scenario<Packed>("pack");
  expect(params(r.at.url).get("q")).toBe("pickup");
  expect(params(r.at.url).get("pack")).toBe("assets/pickup.zip");
  expect(params(r.after.url).get("q")).toBe("pickup");
  expect(params(r.after.url).get("pack")).toBe("assets/pickup.zip");
  expect(r.after.heading).toBe("10 found");
  expect(r.after.value).toBe("pickup");
}, 120_000);

test("typing keeps the tag mark, and the mark's click keeps the words", () => {
  const r = scenario<Tagged>("tag");
  expect(r.ms).toBeGreaterThanOrEqual(0);
  expect(r.ms).toBeLessThan(FOLLOW);
  expect(params(r.typed.url).get("q")).toBe("pickup coin");
  expect(params(r.typed.url).get("tag")).toBe("collectible");
  expect(r.typed.marks).toEqual(["collectible"]);
  expect(params(r.cleared.url).get("q")).toBe("pickup coin");
  expect(params(r.cleared.url).has("tag")).toBe(false);
  expect(r.cleared.marks).toEqual([]);
  expect(r.cleared.value).toBe("pickup coin");
}, 120_000);

test("a query typed anew starts at the top with nothing selected", () => {
  const r = scenario<Freshed>("fresh");
  expect(r.picked.scroll).toBeGreaterThan(0);
  expect(r.picked.selected.length).toBe(1);
  expect(r.after.url).toBe("/?q=wav");
  expect(r.after.heading).toBe("1,504 found");
  expect(r.after.scroll).toBe(0);
  expect(r.after.selected).toEqual([]);
}, 120_000);
