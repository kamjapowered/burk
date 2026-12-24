// every keycap in a keys legend is a button that does its key (docs/design.md,
// decisions/0020), on harness.ts's served root, driven by keycap_drive.ts: the
// search, the asset page, the pack page and the export screen. a keycap
// inside a button (put in bag x) is that button's, and not checked here.
// run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Assetted, Exported, Legend, Packed, Report, Searched } from "./keycap_drive";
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
  const report = ran.get(name) ?? drive<Report>(served, "keycap_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

// buttons says the legend lists caps, each a button.
function buttons(l: Legend, caps: string[]): void {
  expect(l.caps).toEqual(caps);
  expect(l.buttons).toEqual(caps.map(() => true));
}

test("the search's legend: every keycap is a button", () => {
  buttons(scenario<Searched>("search").legend, ["/", "arrows", "enter", "space", "x"]);
}, 60_000);

test("the search's arrows keycap moves the selection: the first slot, then the next", () => {
  const r = scenario<Searched>("search");
  expect(r.arrows.index).toBe("0");
  expect(r.arrowsAgain.index).toBe("1");
}, 60_000);

test("the search's x keycap puts the selected asset in the bag", () => {
  const r = scenario<Searched>("search");
  expect(r.x.counter).toBe("1");
  expect(JSON.parse(r.x.selection || "[]")).toEqual([r.arrowsAgain.id]);
}, 60_000);

test("the search's / keycap focuses find", () => {
  expect(scenario<Searched>("search").slashFocused).toBe(true);
}, 60_000);

test("the search's enter keycap opens the selected asset", () => {
  const r = scenario<Searched>("search");
  expect(r.enter).toBe(`/a/${encodeURIComponent(r.arrowsAgain.id)}`);
}, 60_000);

test("the search's space keycap plays the selected sound", () => {
  expect(scenario<Searched>("search").space).toBe(true);
}, 60_000);

test("the asset page's legend: every keycap is a button; space too for a sound", () => {
  const r = scenario<Assetted>("asset");
  buttons(r.legend, ["x", "esc"]);
  buttons(r.soundLegend, ["space", "x", "esc"]);
}, 60_000);

test("the asset page's x keycap puts it in the bag, esc goes back (to / when loaded)", () => {
  const r = scenario<Assetted>("asset");
  expect(r.x.counter).toBe("1");
  expect(JSON.parse(r.x.selection || "[]")).toEqual([r.gem]);
  expect(r.esc).toBe("/");
}, 60_000);

test("the asset page's space keycap plays the sound", () => {
  expect(scenario<Assetted>("asset").space).toBe(true);
}, 60_000);

test("the pack page's legend: every keycap is a button", () => {
  buttons(scenario<Packed>("pack").legend, ["arrows", "enter", "space", "x", "esc"]);
}, 60_000);

test("the pack page's arrows, x and enter keycaps move, put in bag and open", () => {
  const r = scenario<Packed>("pack");
  expect(r.arrows.index).toBe("0");
  expect(r.arrowsAgain.index).toBe("1");
  expect(r.x.counter).toBe("1");
  expect(JSON.parse(r.x.selection || "[]")).toEqual([r.arrowsAgain.id]);
  expect(r.enter).toBe(`/a/${encodeURIComponent(r.arrowsAgain.id)}`);
}, 60_000);

test("the pack page's space keycap plays the selected sound, esc goes back (to / when loaded)", () => {
  const r = scenario<Packed>("pack");
  expect(r.soundsArrows.id).toBe(r.rain);
  expect(r.space).toBe(true);
  expect(r.esc).toBe("/");
}, 60_000);

test("the export screen's legend: esc is a button, and goes back (to / when loaded)", () => {
  const r = scenario<Exported>("export");
  buttons(r.legend, ["esc"]);
  expect(r.esc).toBe("/");
}, 60_000);
