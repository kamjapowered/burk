// the side's bag stays put and its keys follow the chosen panel
// (decisions/0020), on harness.ts's served root, driven by
// bag_side_drive.ts. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Keycapped, Keyed, Placed, Report, TakenOut } from "./bag_side_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = drive<Report>(served, "bag_side_drive.ts", name, name);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

test("the bag's top never moves: none chosen, a slot, a bag slot, the longest name", () => {
  const r = scenario<Placed>("place");
  expect(r.chosen.every((id) => id !== "")).toBe(true);
  expect(r.tops[0] > 0).toBe(true);
  expect(r.tops).toEqual(r.tops.map(() => r.tops[0]));
}, 60_000);

test("a keycap keeps no focus: enter after the arrows keycap opens the slot it selected", () => {
  const r = scenario<Keycapped>("keycap");
  expect(r.focusedButton).toBe(false);
  expect(r.path).toBe(`/a/${encodeURIComponent(r.first)}`);
}, 60_000);

test("a bag slot the grid lacks: space plays it, enter opens it", () => {
  const r = scenario<Keyed>("keys");
  expect(r.plays).toBe(true);
  expect(r.path).toBe(`/a/${encodeURIComponent(r.rain)}`);
}, 60_000);

test("a take out from the keyboard moves the focus to the next take out, then the bag's heading", () => {
  const r = scenario<TakenOut>("takeout");
  expect(r.afterGem).toBe(r.rain);
  expect(r.afterRain).toBe("h2");
  expect(JSON.parse(r.selection)).toEqual([]);
}, 60_000);
