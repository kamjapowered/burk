// the page title follows ← and → on an asset, and back and forward
// (decisions/0024), driven by title_steps_drive.ts on harness.ts's served
// root. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Report } from "./title_steps_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

test("the title follows the asset stepped to, and back and forward", () => {
  if (served === null) throw new Error("burk serve did not start");
  const r = drive<Report>(served, "title_steps_drive.ts", "title-steps").result;
  expect(r).not.toBeNull();
  if (r === null) return;
  for (const s of [r.first, r.right, r.left]) expect(s.title).toBe(`${s.name} · burk`);
  expect(r.right.name).not.toBe(r.first.name);
  expect(r.left.name).toBe(r.first.name);
  expect([r.escaped, r.exported, r.back, r.forward]).toEqual(["pickup · burk", "export · burk", "pickup · burk", "export · burk"]);
}, 60_000);
