// the export screen while an export is out (decisions/0018), on
// harness.ts's served root, driven by export_busy_drive.ts: a change
// meanwhile neither drops the export's answer nor turns export back on.
// the export goes into a temp game this file makes. run by just e2e.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Report } from "./export_busy_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
  mkdirSync(join(served.games, "busy"), { recursive: true });
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

test("a folder changed while the export is out: export stays disabled, then the done line shows", () => {
  if (served === null) throw new Error("burk serve did not start");
  const r = drive<Report>(served, "export_busy_drive.ts", "busy", "busy").result;
  expect(r).not.toBeNull();
  expect(r?.posts).toBe(1);
  expect(r?.disabledWhileOut).toBe(true);
  expect(r?.line).toBe("exported 2 files into busy, listed in assets/burk.json.");
}, 60_000);
