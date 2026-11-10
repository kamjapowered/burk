// a step keeps the asset page on screen until the next is read, on
// harness.ts's served root, driven by asset_step_keep_drive.ts. run by
// just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Kept, Report } from "./asset_step_keep_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

test("holding → never leaves the screen without an asset page", () => {
  if (served === null) throw new Error("burk serve did not start");
  const r = drive<Report>(served, "asset_step_keep_drive.ts", "keep", "keep").result as Kept;
  expect({ steps: r.steps, blanks: r.blanks, ended: r.ended }).toEqual({ steps: 10, blanks: 0, ended: r.want });
}, 120_000);
