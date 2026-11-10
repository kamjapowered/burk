// the pack page's licence form and side in a real browser (decisions/0017,
// 0009), on harness.ts's served root, driven by pack_form_drive.ts: a
// refused confirm, and what a tab switch keeps. run by just e2e, which
// sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Kept, Refused, Report } from "./pack_form_drive";
import { drive, serve, type Served } from "./harness";
import { packPage } from "./pack_page";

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
  const report = ran.get(name) ?? drive<Report>(served, "pack_form_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

test("a refused confirm shows the server's error on the error line and leaves the form to try again", () => {
  const r = scenario<Refused>("refused");
  expect(r.message).toBe("the pack holds no file License.txt");
  expect(r.enabledAfter).toBe(true);
  expect(r.form.mark?.text).toBe("not confirmed");
  expect(r.form.confirms).toHaveLength(1);
}, 60_000);

test("confirm is disabled while its PUT is out, so a second click sends nothing", () => {
  const r = scenario<Refused>("refused");
  expect(r.disabledWhileSent).toBe(true);
  expect(r.puts).toBe(1);
}, 60_000);

test("a tab switch keeps the side: the radio picked, the label and the tag half typed", () => {
  const r = scenario<Kept>("kept");
  expect(r.url).toBe(`${packPage("assets/meadow.zip")}?kind=image`);
  expect(r.sameSide).toBe(true);
  expect(r.checked).toBe("COPYING");
  expect(r.label).toBe("half a lab");
  expect(r.tag).toBe("coz");
}, 60_000);

test("escape after a tab switch steps back to the tab before", () => {
  const r = scenario<Kept>("kept");
  expect(r.escaped).toBe(packPage("assets/meadow.zip"));
}, 60_000);
