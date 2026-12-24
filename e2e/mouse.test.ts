// the mouse does what the keys do (docs/design.md, decisions/0020), on harness.ts's
// served root, driven by mouse_drive.ts: a double click opens a slot, a slot
// is a link to its asset page, and the side bag's slots select, open and
// take out. behaviour and structure, never pixels. the keys legend's
// keycaps are keycap.test.ts's. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Bagged, Doubled, Linked, Report, Slot } from "./mouse_drive";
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
  const report = ran.get(name) ?? drive<Report>(served, "mouse_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

const assetPath = (id: string) => `/a/${encodeURIComponent(id)}`;

function linked(slots: Slot[]): void {
  expect(slots.length > 0).toBe(true);
  for (const s of slots) expect([s.tag, s.href]).toEqual(["a", assetPath(s.id)]);
}

test("a double click opens a slot: on the search, on the pack grid", () => {
  const r = scenario<Doubled>("double");
  expect(r.search.path).toBe(assetPath(r.search.id));
  expect(r.pack.path).toBe(assetPath(r.pack.id));
}, 60_000);

test("a double click on a slot of the side bag opens that asset", () => {
  const r = scenario<Doubled>("double");
  expect(r.bag.path).toBe(assetPath(r.bag.id));
}, 60_000);

test("a slot is a link to /a/<id>, on the search and on the pack page", () => {
  const r = scenario<Linked>("links");
  expect(r.slots).toHaveLength(10);
  linked(r.slots);
  linked(r.packSlots);
}, 60_000);

test("a plain click on a slot only selects it: no tab, the page stays", () => {
  const r = scenario<Linked>("links");
  expect(r.plain.newTab).toBe("");
  expect(r.plain.stays).toBe("/?q=pickup");
  expect(r.plain.pages).toBe(1);
  expect(r.plain.selected).toEqual([r.plain.id]);
}, 60_000);

test("a ctrl click on a slot opens its asset in a new tab; the first page stays put", () => {
  const r = scenario<Linked>("links");
  expect(r.ctrl.newTab).toBe(assetPath(r.ctrl.id));
  expect(r.ctrl.newTabShows).toBe(r.ctrl.id);
  expect(r.ctrl.stays).toBe("/?q=pickup");
}, 60_000);

test("a middle click on a slot opens its asset in a new tab; the first page stays put", () => {
  const r = scenario<Linked>("links");
  expect(r.middle.newTab).toBe(assetPath(r.middle.id));
  expect(r.middle.newTabShows).toBe(r.middle.id);
  expect(r.middle.stays).toBe("/?q=pickup");
}, 60_000);

test("a bag slot whose asset is in the grid selects it there, and the chosen panel shows it", () => {
  const r = scenario<Bagged>("bag");
  expect(r.gemClicked.selected).toEqual([r.gem]);
  expect(r.gemClicked.chosen).toBe(r.gem);
  expect(r.gemClicked.url).toBe("/?q=pickup");
}, 60_000);

test("a bag slot whose asset the grid lacks shows it in the chosen panel, no slot selected", () => {
  const r = scenario<Bagged>("bag");
  expect(r.rainClicked.selected).toEqual([]);
  expect(r.rainClicked.chosen).toBe(r.rain);
  expect(r.rainClicked.chosenName).toBe("rain.wav");
  expect(r.rainClicked.url).toBe("/?q=pickup");
}, 60_000);

test("each bag slot holding an asset has a take out, shown without hover", () => {
  const r = scenario<Bagged>("bag");
  expect(r.takeOuts).toEqual([r.gem, r.rain]);
  expect(r.takeOutsShown).toBe(true);
}, 60_000);

test("take out empties the bag of that asset: the counter, the storage, its folder, the slot's mark", () => {
  const r = scenario<Bagged>("bag");
  expect(r.takenOut.counter).toBe("1");
  expect(JSON.parse(r.takenOut.selection)).toEqual([r.rain]);
  expect(JSON.parse(r.takenOut.folders)).toEqual({ [r.rain]: "sfx" });
  expect(r.takenOut.slots).toEqual([r.rain]);
  expect(r.takenOut.gemInBag).toBe(false);
  expect(r.takenOut.url).toBe("/?q=pickup");
}, 60_000);
