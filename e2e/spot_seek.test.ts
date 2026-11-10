// a tab switch, or an asset opened, while the grid still seeks a slot past its loaded pages, on
// harness.ts's served root, driven by spot_seek_drive.ts with the pages
// after the first held back: the wait says it is loading, a second switch
// keeps the carried asset and the left tab's spot, and a selection made by
// the user meanwhile wins. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Back, Report, Seek } from "./spot_seek_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario<R = Seek>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = drive<Report>(served, "spot_seek_drive.ts", `seek-${name}`, name);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

test("a switch during a seek keeps the carried asset and the seeking tab's kept spot", () => {
  const r = scenario("switch");
  expect(r.loading).toMatch(/^loading /);
  expect(r.selected).toEqual([r.want]);
  expect(r.index).toBe(8_005);
  expect(r.again).toEqual([r.againWant]);
}, 120_000);

test("a click during a seek wins over the carried asset", () => {
  const r = scenario("click");
  expect(r.loading).toMatch(/^loading /);
  expect(r.selected).toEqual([r.want]);
  expect(r.index).toBe(3);
}, 120_000);

test("an arrow during a seek wins over the carried asset", () => {
  const r = scenario("arrow");
  expect(r.selected).toEqual([r.want]);
  expect(r.index).toBe(0);
}, 120_000);

test("an asset opened during a seek: back, its slot is selected, in view and focused, the grid where it was left", () => {
  const r = scenario<Back>("open");
  expect(r.opened).toBe(r.want);
  expect(r.url).toBe("/?q=cell");
  expect(r.left > 0).toBe(true);
  expect(Math.round(r.scroll)).toBe(Math.round(r.left));
  expect(r.selected).toEqual([r.want]);
  expect(r.inView).toBe(true);
  expect(r.focused).toBe(r.want);
  expect(r.pagesAfter).toBe(0);
}, 120_000);

test("a bag slot's asset opened during a seek: back, the grid is where it was left", () => {
  const r = scenario<Back>("bag");
  expect(r.opened).not.toBe("");
  expect(r.url).toBe("/?q=cell");
  expect(r.left > 0).toBe(true);
  expect(Math.round(r.scroll)).toBe(Math.round(r.left));
  expect(r.pagesAfter).toBe(0);
}, 120_000);
