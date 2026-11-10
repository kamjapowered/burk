// search as you type, on harness.ts's served root, driven by find_drive.ts:
// the grid follows find after a short pause, no enter needed; one burst of
// typing is one history entry; enter still searches at once; a late answer
// never overwrites a newer one; an empty field is every asset
// (decisions/0019). behaviour, never pixels. run by just e2e, which sets
// BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Assetted, Emptied, Entered, Paused, Report, Staled, Typed } from "./find_drive";
import { FOLLOW } from "./find_page";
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
  const report = ran.get(name) ?? drive<Report>(served, "find_drive.ts", `find-${name}`, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

test("typing in find updates the url and the grid after a short pause, no enter", () => {
  const r = scenario<Typed>("type");
  expect(r.ms).toBeGreaterThanOrEqual(0);
  expect(r.ms).toBeLessThan(FOLLOW);
  expect(r.after.url).toBe("/?q=door");
  expect(r.after.heading).toBe("3 found");
  expect(r.after.tiles).toBe(3);
  expect(r.after.value).toBe("door");
}, 120_000);

test("a burst of keys a few ms apart asks one search, for the words typed", () => {
  const r = scenario<Typed>("type");
  expect(r.asked).toEqual(["door"]);
}, 120_000);

test("typing keeps the focus in find", () => {
  const r = scenario<Typed>("type");
  expect(r.after.focused).toBe(true);
}, 120_000);

test("a burst of typing is one history entry: back returns to the search before it", () => {
  const r = scenario<Typed>("type");
  expect(r.after.history - r.before.history).toBe(1);
  expect(r.back.url).toBe("/?q=pickup");
  expect(r.back.value).toBe("pickup");
  expect(r.back.heading).toBe("10 found");
}, 120_000);

test("typing on after a pause replaces the entry typing made; a tab click ends the burst", () => {
  const r = scenario<Paused>("pause");
  expect(r.paused).toBeGreaterThanOrEqual(0);
  expect(r.typed.url).toBe("/?q=door");
  expect(r.typed.history - r.before.history).toBe(1);
  expect(r.tabbed.history - r.typed.history).toBe(1);
  expect(r.again.url).toBe("/?q=doors&kind=audio");
  expect(r.again.history - r.tabbed.history).toBe(1);
  expect(r.backs).toEqual(["/?q=door&kind=audio", "/?q=door", "/?q=pickup"]);
  expect(r.backValues).toEqual(["door", "door", "pickup"]);
}, 120_000);

test("enter still searches at once, and its search is asked once", () => {
  const r = scenario<Entered>("enter");
  expect(r.at.url).toBe("/?q=door");
  expect(r.entered.heading).toBe("3 found");
  expect(r.doorAsked).toBe(1);
  expect(r.entered.history - r.before.history).toBe(1);
}, 120_000);

test("enter after a burst adds no entry of its own", () => {
  const r = scenario<Entered>("enter");
  expect(r.burst.url).toBe("/?q=doors");
  expect(r.committed.url).toBe("/?q=doors");
  expect(r.committed.history - r.entered.history).toBe(1);
  expect(r.back.url).toBe("/?q=door");
}, 120_000);

test("a late answer for words typed past never overwrites the newer one", () => {
  const r = scenario<Staled>("stale");
  expect(r.asked).toContain("pi");
  expect(r.asked.at(-1)).toBe("pickup");
  expect(r.after.url).toBe("/?q=pickup");
  expect(r.after.heading).toBe("10 found");
  expect(r.after.tiles).toBe(10);
  expect(r.after.value).toBe("pickup");
}, 120_000);

test("an emptied find shows every asset", () => {
  const r = scenario<Emptied>("empty");
  expect(r.every).toMatch(/^[0-9,]+ assets$/);
  expect(r.ms).toBeGreaterThanOrEqual(0);
  expect(r.ms).toBeLessThan(FOLLOW);
  expect(r.after.url).toBe("/?q=");
  expect(r.after.heading).toBe(r.every);
  expect(r.after.tiles).toBeGreaterThan(0);
  expect(r.after.history - r.before.history).toBe(1);
}, 120_000);

test("typing in find on an asset page shows the search, find still focused; back returns to the asset", () => {
  const r = scenario<Assetted>("asset");
  expect(r.ms).toBeGreaterThanOrEqual(0);
  expect(r.ms).toBeLessThan(FOLLOW);
  expect(r.after.url).toBe("/?q=pickup");
  expect(r.after.tiles).toBe(10);
  expect(r.after.focused).toBe(true);
  expect(r.after.value).toBe("pickup");
  expect(r.after.history - r.before.history).toBe(1);
  expect(r.back.url).toBe(`/a/${r.id}`);
}, 120_000);
