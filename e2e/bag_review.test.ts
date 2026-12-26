// the bag's to review tab (decisions/0033 §5, §8, docs/design.md) on
// harness.ts's served root, driven by bag_review_drive.ts at 1440×900;
// bag_page.ts holds the contract.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
  mkdirSync(join(import.meta.dir, "shots", "m22.3-live"), { recursive: true });
  const id = async (words: string, path: string) => {
    const res = await fetch(`${served?.url}/api/search?q=${words}&limit=200`);
    const hit = ((await res.json()) as { hits: { id: string; path: string }[] }).hits.find((h) => h.path === path);
    if (hit === undefined) throw new Error(`no ${path}`);
    return hit.id;
  };
  const coin = await id("pickup_coin", "Sprites/pickup_coin.png");
  const heart = await id("pickup_heart", "Sprites/pickup_heart.png");
  const gem = await id("pickup_gem_blue", "Sprites/pickup_gem_blue.png");
  const ogg = await id("pickup_coin_01", "Audio/pickup_coin_01.ogg");
  const font = await id("pickup_pixel", "Fonts/pickup_pixel.ttf");
  const step = await id("footstep_grass", "Audio/footstep_grass.wav");
  served.cli(["shortlist", "create", "level-one", coin, heart, gem, ogg, font, "--note", "gems and coins for level one"]);
  served.cli(["shortlist", "decide", "level-one", "--reject", ogg]);
  served.cli(["shortlist", "create", "steps", step, gem]);
  served.cli(["shortlist", "create", "old", coin]);
  served.cli(["shortlist", "close", "old"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

// decisions changes the lists, so it runs last.
for (const [name, sentence] of [
  ["groups", "open shortlists are headed groups of 128 px slots, a note under its name, rejected ones dimmed, with no dropdown or middot"],
  ["inspector", "a slot chosen shows the assets sidebar's four zones, with pick and reject in the fourth"],
  ["keyboard", "a focused review tile plays and expands with the keyboard"],
  ["decisions", "pick records the decision on its list and adds to selected; reject records it and dims the slot"],
]) {
  test(sentence, () => {
    if (served === null) throw new Error("burk serve did not start");
    expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "bag_review_drive.ts", name, name).done).toBe(true);
  }, 60_000);
}
