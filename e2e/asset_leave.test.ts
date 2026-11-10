// the asset page's sound as the page is left and as its fields are typed
// in (decisions/0016), in a real browser on harness.ts's served root,
// driven by asset_leave_drive.ts. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Leaving, Left, Report, Typing } from "./asset_leave_drive";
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
  const report = ran.get(name) ?? drive<Report>(served, "asset_leave_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

function wantStopped(l: Left): void {
  expect(l.path).toBe("/");
  expect(l.playedBefore > 0.2).toBe(true);
  expect(l.paused).toBe(true);
  expect(l.moved).toBe(0);
}

test("leaving the asset page by escape stops its sound", () => {
  wantStopped(scenario<Leaving>("leave").escape);
}, 60_000);

test("leaving the asset page by the browser's back stops its sound", () => {
  wantStopped(scenario<Leaving>("leave").back);
}, 60_000);

test("a space typed into the tag field is the field's: the sound does not start", () => {
  const r = scenario<Typing>("typed");
  expect(r.tag).toEqual({ value: " ", playing: 0 });
}, 60_000);

test("a space typed into a font's sample field is the field's: no sound starts", () => {
  const r = scenario<Typing>("typed");
  expect(r.sample).toEqual({ value: "the quick brown fox jumps over the lazy dog ", playing: 0 });
}, 60_000);
