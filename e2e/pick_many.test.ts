// picking many (docs/design.md), on harness.ts's served root, driven by
// pick_many_drive.ts: shift-click and shift-arrows pick a range of slots on
// the search and the pack grid, every picked slot .selected; the side says
// how many; x and the picked panel's button put them all in the bag, or
// take them all out when all are in. a plain click or arrow, esc, a tab and
// a new page collapse the range; enter opens, and space plays, the slot
// moved to last. behaviour and structure, never pixels. run by just e2e,
// which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Packed, Report, Searched } from "./pick_many_drive";
import { packPage } from "./pack_page";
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
  const report = ran.get(name) ?? drive<Report>(served, "pick_many_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

const search = "/?q=pickup";

test("shift-click picks the slots from the last plain selection to it, every one .selected; no new window, the page stays", () => {
  const r = scenario<Searched>("search");
  expect(r.windowed).toBe(false);
  expect(r.shiftClicked.selected).toEqual(r.ids.slice(1, 4));
  expect(r.shiftClicked.url).toBe(search);
}, 60_000);

test("shift and an arrow go on picking from the same anchor", () => {
  const r = scenario<Searched>("search");
  expect(r.shiftArrowed.selected).toEqual(r.ids.slice(1, 5));
}, 60_000);

test("the side shows how many are picked in the chosen panel's place, with one put in bag on x", () => {
  const r = scenario<Searched>("search");
  expect([r.shiftClicked.picked, r.shiftClicked.chosen, r.shiftClicked.button, r.shiftClicked.legend]).toEqual(["3 picked", "", "put in bag", "put in bag"]);
  expect(r.shiftArrowed.picked).toBe("4 picked");
}, 60_000);

test("x puts every picked asset in the bag at once: the counter, the storage in the grid's order, the marks, the side bag", () => {
  const r = scenario<Searched>("search");
  const four = r.ids.slice(1, 5);
  expect([r.x.counter, r.x.selection, r.x.inBag, r.x.slots]).toEqual(["4", four, four, four]);
  expect([r.x.selected, r.x.button, r.x.legend]).toEqual([four, "take out", "take out"]);
}, 60_000);

test("a range with any asset out puts in: the button puts the missing ones in at the bag's end", () => {
  const r = scenario<Searched>("search");
  expect([r.mixed.selected, r.mixed.picked, r.mixed.button]).toEqual([r.ids.slice(0, 3), "3 picked", "put in bag"]);
  const five = [...r.ids.slice(1, 5), r.ids[0]];
  expect([r.buttoned.counter, r.buttoned.selection, r.buttoned.button]).toEqual(["5", five, "take out"]);
}, 60_000);

test("a range all in the bag takes them all out: x leaves the others", () => {
  const r = scenario<Searched>("search");
  const left = r.ids.slice(3, 5);
  expect([r.xAll.counter, r.xAll.selection, r.xAll.inBag, r.xAll.slots, r.xAll.button]).toEqual(["2", left, left, left, "put in bag"]);
}, 60_000);

test("a plain arrow collapses the range, moving on from the slot moved to last", () => {
  const r = scenario<Searched>("search");
  expect([r.arrowed.selected, r.arrowed.picked, r.arrowed.chosen]).toEqual([[r.ids[3]], "", r.ids[3]]);
}, 60_000);

test("esc collapses a range to the slot moved to last; the search stays", () => {
  const r = scenario<Searched>("search");
  expect([r.escaped.selected, r.escaped.picked, r.escaped.chosen, r.escaped.url]).toEqual([[r.ids[1]], "", r.ids[1], search]);
}, 60_000);

test("enter with a range opens the slot moved to last; back, it is selected alone", () => {
  const r = scenario<Searched>("search");
  expect(r.opened).toBe(`/a/${encodeURIComponent(r.ids[2])}`);
  expect([r.back.selected, r.back.picked, r.back.chosen, r.back.url]).toEqual([[r.ids[2]], "", r.ids[2], search]);
}, 60_000);

test("space with a range plays the slot moved to last, when it is audio", () => {
  const r = scenario<Searched>("search");
  expect(r.played).toBe(`/raw/${encodeURIComponent(r.ogg)}`);
}, 60_000);

test("a tab switch carries the slot moved to last alone, as a single selection is carried", () => {
  const r = scenario<Searched>("search");
  expect([r.carried.selected, r.carried.picked, r.carried.chosen]).toEqual([[r.gem], "", r.gem]);
}, 60_000);

test("on the pack grid, shift-click picks a range, no new window; the side says how many", () => {
  const r = scenario<Packed>("pack");
  expect(r.windowed).toBe(false);
  expect([r.shiftClicked.selected, r.shiftClicked.picked, r.shiftClicked.button, r.shiftClicked.legend, r.shiftClicked.url]).toEqual([
    r.ids.slice(0, 3),
    "3 picked",
    "put in bag",
    "put in bag",
    packPage("assets/town pack.zip"),
  ]);
}, 60_000);

test("on the pack grid, x puts them all in; esc collapses the range and stays on the pack", () => {
  const r = scenario<Packed>("pack");
  expect([r.x.counter, r.x.selection, r.x.inBag, r.x.legend]).toEqual(["3", r.ids.slice(0, 3), r.ids.slice(0, 3), "take out"]);
  expect([r.escaped.selected, r.escaped.picked, r.escaped.url]).toEqual([[r.ids[2]], "", packPage("assets/town pack.zip")]);
}, 60_000);
