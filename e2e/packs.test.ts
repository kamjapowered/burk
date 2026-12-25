// the packs view (decisions/0033 §7), on harness.ts's served root plus
// viewer3d_fixtures.ts's models and a broken zip, driven by packs_drive.ts
// at 1440×900.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";
import { writeModels } from "./viewer3d_fixtures";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
  const root = join(dirname(served.games), "assets");
  writeModels(root);
  served.cli(["licence", "assets/pickup.zip", "--file", "License.txt", "--label", "CC0"]);
  served.cli(["tag", "assets/pickup.zip", "loot"]);
  writeFileSync(join(root, "broken.zip"), "junk");
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

// confirm comes last: it changes what the others read.
for (const [scenario, name] of [
  ["tabs", "all, unconfirmed and unreadable tabs filter the packs, each with its count"],
  ["rows", "a pack is one line with a content thumbnail, unboxed count and size and one status; only a broken one says why"],
  ["sidebar", "a selected pack shows four samples, its tags and its licence, repeating nothing of its row"],
  ["open", "open pack and a double click open assets filtered by a pack token"],
  ["confirm", "a licence is confirmed from a file select and a label"],
]) {
  test(name, () => {
    if (served === null) throw new Error("burk serve did not start");
    expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "packs_drive.ts", scenario, scenario).done).toBe(true);
  }, 60_000);
}
