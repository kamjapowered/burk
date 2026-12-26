import { afterAll, beforeAll, expect, test } from "bun:test";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve(true);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

for (const [scenario, name] of [
  ["tabs", "asset tabs list static models, animations, video and other with sibling counts"],
  ["projects", "archive and project are clickable content filters under other"],
  ["video", "a video plays inline with custom controls, expands and stops when left"],
]) {
  test(name, () => {
    if (served === null) throw new Error("burk serve did not start");
    expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "categories_drive.ts", scenario, scenario).done).toBe(true);
  }, 60_000);
}
