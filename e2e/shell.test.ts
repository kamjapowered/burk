// the shell every view shares (decisions/0033, docs/design.md), on
// harness.ts's served root, driven by shell_drive.ts at 1440×900.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
  const res = await fetch(`${served.url}/api/search?q=pickup_gem_blue`);
  const gem = ((await res.json()) as { hits: { id: string }[] }).hits[0].id;
  served.cli(["tag", gem, "collectible"]);
  served.cli(["shortlist", "create", "picks", gem]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

for (const [scenario, name] of [
  ["geometry", "the toolbar, inventory, tabs and sidebar sit at the same places on every view"],
  ["toolbar", "the toolbar is the logo, a centered 520 px search with its magnifier, and four 36 px pixel icon slots"],
  ["still", "the toolbar does not move between views"],
  ["nav", "the four slots lead to assets, packs, the bag and settings"],
  ["badge", "the bag's badge is capped at 99+ and never moves the icon"],
  ["scope", "the search has an all or this view toggle"],
  ["tokens", "the pack and tag filters are tokens in the search bar, each removed by a click"],
  ["clickOnly", "no view has a keys panel, a keycap, or a middot in the new views"],
]) {
  test(name, () => {
    if (served === null) throw new Error("burk serve did not start");
    expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "shell_drive.ts", scenario, scenario).done).toBe(true);
  }, 60_000);
}
