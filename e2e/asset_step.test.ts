// moving without going back (docs/design.md), on harness.ts's served root,
// driven by asset_step_drive.ts: on an asset page opened from a grid (the
// search or a pack), ← and → open the grid's previous and next asset,
// replacing the url, and one back returns to the grid on the asset ended
// on. behaviour, never pixels. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Deep, Direct, Edged, Report, Shown, Sounded, Spot, Walked } from "./asset_step_drive";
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
  const report = ran.get(name) ?? drive<Report>(served, "asset_step_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

const assetPath = (id: string) => `/a/${encodeURIComponent(id)}`;

// showing says s is id's page, the history as long as at.
function showing(s: Shown, id: string, at: Shown): void {
  expect({ url: s.url, id: s.id, history: s.history }).toEqual({ url: assetPath(id), id, history: at.history });
}

// landed says the grid at path is back with id selected, in view and
// focused, at index, the chosen panel showing it on the search.
function landed(s: Spot, path: string, id: string, index: number, search = true): void {
  expect({ url: s.url, selected: s.selected, index: s.index, inView: s.inView, focused: s.focused })
    .toEqual({ url: path, selected: [id], index, inView: true, focused: id });
  if (search) expect(s.chosen).toBe(id);
}

const arrowKeys: [string, string][] = [["←", "previous"], ["→", "next"]];

test("on an asset page opened from the search, → opens the next asset of its grid, the url replaced", () => {
  const r = scenario<Walked>("walk");
  showing(r.opened, r.ids[0], r.opened);
  expect(r.walked).toBe(41);
  showing(r.ended, r.ids[40], r.opened);
}, 120_000);

test("← opens the previous asset of the grid, and does nothing on its first", () => {
  const r = scenario<Walked>("walk");
  showing(r.left, r.ids[0], r.opened);
  showing(r.ended, r.ids[40], r.opened);
}, 120_000);

test("escape after moving returns to the grid, on the asset ended on: selected, in view, focused", () => {
  const r = scenario<Walked>("walk");
  landed(r.back, "/?q=cell", r.ids[40], 40);
  expect(r.arrowed.selected).toEqual([r.ids[41]]);
  expect(r.arrowed.index).toBe(41);
}, 120_000);

test("the browser's back after moving returns to the grid too, on the asset ended on", () => {
  const r = scenario<Walked>("walk");
  landed(r.browserBack, "/?q=cell", r.ids[40], 40);
}, 120_000);

test("the asset page's legend lists ← previous and → next while they work, and its ← keycap moves", () => {
  const r = scenario<Walked>("walk");
  for (const keys of [r.keys, r.endedKeys]) {
    expect(keys.slice(0, 2)).toEqual(arrowKeys);
    expect(keys.map(([k]) => k)).toEqual(["←", "→", "x", "esc"]);
  }
  showing(r.keycap, r.ids[40], r.opened);
}, 120_000);

test("→ on the last asset of the grid does nothing, and back lands on it", () => {
  const r = scenario<Edged>("edge");
  showing(r.lastOpened, r.last, r.lastOpened);
  showing(r.lastRight, r.last, r.lastOpened);
  landed(r.lastBack, "/?q=pickup", r.last, 9);
}, 120_000);

test("on the pack page's grid: ← on the first does nothing, → opens the next, escape lands on it", () => {
  const r = scenario<Edged>("edge");
  showing(r.firstOpened, r.first, r.firstOpened);
  showing(r.firstLeft, r.first, r.firstOpened);
  showing(r.firstRight, r.second, r.firstOpened);
  landed(r.packBack, `/p/${encodeURIComponent("assets/town pack.zip")}`, r.second, 1, false);
}, 120_000);

test("an asset page loaded by its url, no grid behind it: ← and → do nothing, and its legend lacks them", () => {
  const r = scenario<Direct>("direct");
  showing(r.right, r.id, r.opened);
  showing(r.left, r.id, r.opened);
  expect(r.keys.map(([k]) => k)).toEqual(["x", "esc"]);
}, 120_000);

test("a playing sound stops when ← moves to another asset", () => {
  const r = scenario<Sounded>("sound");
  expect(r.before).not.toBe("");
  expect(r.playing).toBe(true);
  expect(r.moved.id).toBe(r.before);
  expect(r.moved.url).toBe(assetPath(r.before));
  expect(r.oldPaused).toBe(true);
  expect(r.allPaused).toBe(true);
}, 120_000);

test("→ past the grid's fetched hits opens the next hit, fetched, and back lands on it", () => {
  const r = scenario<Deep>("deep");
  expect(r.heldBack > 0).toBe(true);
  showing(r.opened, r.last, r.opened);
  showing(r.moved, r.next, r.opened);
  landed(r.back, "/?q=cell", r.next, 200);
}, 120_000);
