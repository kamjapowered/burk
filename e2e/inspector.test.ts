// the asset sidebar and the expanded viewer (decisions/0033 §5, §6), on
// harness.ts's served root plus viewer3d_fixtures.ts's models, driven by
// inspector_drive.ts at 1440×900.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";
import { writeModels } from "./viewer3d_fixtures";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve(true);
  writeModels(join(dirname(served.games), "assets"));
  const res = await fetch(`${served.url}/api/search?q=pickup_gem_blue`);
  const gem = ((await res.json()) as { hits: { id: string }[] }).hits[0].id;
  served.cli(["tag", gem, "collectible"]);
  served.cli(["licence", "assets/pickup.zip", "--file", "License.txt", "--label", "CC0"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

for (const [scenario, name] of [
  ["zonesAcrossTypes", "the four zones hold their places across image, audio, font, model and other"],
  ["image", "an image is pure pixels on a checkerboard, its scale in the toolbar, its marks hugging with no labels"],
  ["audio", "a sound's waveform is its timeline: click and drag seek, with play and loop under it"],
  ["stops", "leaving assets stops the sidebar's sound"],
  ["font", "a font is a specimen, its sample typed in the toolbar"],
  ["model", "a model is a live viewport, its clips chosen in the toolbar"],
  ["unpreviewed", "what has no preview shows its extension; a file not indexed has no bag, copy or tags"],
  ["bag", "put in bag and take out are pinned at the bottom beside copy"],
  ["tags", "tags are added with +, removed, and a refused one says why"],
  ["packLink", "the pack link filters assets to the pack with a token"],
  ["expand", "expand fills the inventory and collapse returns to the same scroll and selection"],
  ["keyboardAndCopy", "keyboard shortcuts and copying the asset name"],
  ["direct", "an asset's url loads expanded, with one preview and its full path"],
]) {
  test(name, () => {
    if (served === null) throw new Error("burk serve did not start");
    expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "inspector_drive.ts", scenario, scenario).done).toBe(true);
  }, 60_000);
}
