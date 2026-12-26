import { afterAll, beforeAll, expect, test } from "bun:test";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;
beforeAll(async () => { served = await serve(); }, 120_000);
afterAll(async () => { await served?.stop(); });
for (const [scenario, name] of [
  ["magnifier", "the search magnifier fits inside the search at no more than 18 px"],
  ["slots", "all four toolbar icons are inset and smaller than 32 px in 36 px slots"],
  ["credits", "settings visibly credits the bundled assets"],
]) {
  test(name, () => {
    if (served === null) throw new Error("burk serve did not start");
    expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "polish_drive.ts", scenario, scenario).done).toBe(true);
  }, 60_000);
}
