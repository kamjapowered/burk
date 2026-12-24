// x puts in the bag or takes out, everywhere (docs/design.md), on harness.ts's
// served root, driven by bag_toggle_drive.ts: the search's grid, the pack's
// grid, the asset page and the chosen panel. the button says which, "put in
// bag" or "take out", its keycap x, and the legend's x row says the same;
// the bar's counter, burk.selection, the slots' mark and the side bag
// follow. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Assetted, Bag, Chosen, Packed, Report, Searched } from "./bag_toggle_drive";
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
  const report = ran.get(name) ?? drive<Report>(served, "bag_toggle_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

const put = { verb: "put in bag", cap: "x" };
const takeOut = { verb: "take out", cap: "x" };

// held says the bag holds ids alone, the counter and burk.selection saying so.
function held(b: Bag, ids: string[]): void {
  expect({ counter: b.counter, selection: b.selection }).toEqual({ counter: String(ids.length), selection: ids });
}

test("on the search, x puts the selected asset in the bag: counter, selection, its slot's mark, the side bag", () => {
  const r = scenario<Searched>("search");
  held(r.picked, []);
  held(r.x, [r.gem]);
  expect(r.x.inBag).toEqual([r.gem]);
  expect(r.x.slots).toEqual([r.gem]);
}, 60_000);

test("on the search, x again takes it out: counter, selection, its slot's mark, the side bag", () => {
  const r = scenario<Searched>("search");
  held(r.xAgain, []);
  expect(r.xAgain.inBag).toEqual([]);
  expect(r.xAgain.slots).toEqual([]);
}, 60_000);

test("the chosen panel's button says put in bag or take out, its keycap x, and the legend's x row says the same", () => {
  const r = scenario<Searched>("search");
  expect(r.start.legend).toBe("put in bag");
  expect([r.picked.button, r.picked.legend]).toEqual([put, "put in bag"]);
  expect([r.x.button, r.x.legend]).toEqual([takeOut, "take out"]);
  expect([r.xAgain.button, r.xAgain.legend]).toEqual([put, "put in bag"]);
}, 60_000);

test("the chosen panel's button puts in the bag, then takes out", () => {
  const r = scenario<Searched>("search");
  held(r.clicked, [r.gem]);
  expect([r.clicked.inBag, r.clicked.slots, r.clicked.button, r.clicked.legend]).toEqual([[r.gem], [r.gem], takeOut, "take out"]);
  held(r.clickedAgain, []);
  expect([r.clickedAgain.inBag, r.clickedAgain.slots, r.clickedAgain.button, r.clickedAgain.legend]).toEqual([[], [], put, "put in bag"]);
}, 60_000);

test("on the pack page, x puts the selected asset in the bag and x again takes it out; the legend follows", () => {
  const r = scenario<Packed>("pack");
  held(r.picked, []);
  expect(r.picked.legend).toBe("put in bag");
  held(r.x, [r.roof]);
  expect([r.x.inBag, r.x.legend]).toEqual([[r.roof], "take out"]);
  held(r.xAgain, []);
  expect([r.xAgain.inBag, r.xAgain.legend]).toEqual([[], "put in bag"]);
}, 60_000);

test("on the asset page, the button and x put in the bag or take out, the button and the legend saying which", () => {
  const r = scenario<Assetted>("asset");
  held(r.opened, []);
  expect([r.opened.button, r.opened.legend]).toEqual([put, "put in bag"]);
  held(r.clicked, [r.gem]);
  expect([r.clicked.button, r.clicked.legend]).toEqual([takeOut, "take out"]);
  held(r.x, []);
  expect([r.x.button, r.x.legend]).toEqual([put, "put in bag"]);
  held(r.xAgain, [r.gem]);
  expect([r.xAgain.button, r.xAgain.legend]).toEqual([takeOut, "take out"]);
}, 60_000);

test("an asset page loaded with its asset in the bag says take out", () => {
  const r = scenario<Assetted>("asset");
  held(r.reloaded, [r.gem]);
  expect([r.reloaded.button, r.reloaded.legend]).toEqual([takeOut, "take out"]);
}, 60_000);

test("a bag slot the grid lacks, shown in the chosen panel: x takes it out and puts it back, the panel staying", () => {
  const r = scenario<Chosen>("chosen");
  held(r.shown, [r.gem]);
  expect([r.shown.chosen, r.shown.button, r.shown.legend]).toEqual([r.gem, takeOut, "take out"]);
  held(r.x, []);
  expect([r.x.chosen, r.x.slots, r.x.button, r.x.legend]).toEqual([r.gem, [], put, "put in bag"]);
  held(r.xAgain, [r.gem]);
  expect([r.xAgain.chosen, r.xAgain.slots, r.xAgain.button]).toEqual([r.gem, [r.gem], takeOut]);
}, 60_000);
