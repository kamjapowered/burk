import { afterAll, beforeAll, expect, test } from "bun:test";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";
import { writeModels } from "./viewer3d_fixtures";

let served: Served | null = null;
beforeAll(async () => {
  served = await serve();
  writeModels(join(dirname(served.games), "assets"));
}, 120_000);
afterAll(async () => { await served?.stop(); });

test("custom dropdowns work in assets, packs and bag", () => {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "dropdown_drive.ts", "dropdown", "dropdown").done).toBe(true);
}, 60_000);
