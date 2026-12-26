// unified tags ui in burk serve (decisions/0034): tag-backed tabs, browsable
// tag-filter strip with repeatable [tag ×] search-bar tokens, and read-only
// derived tags in the asset sidebar, driven by unified_tags_drive.ts at 1440×900.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
  const res = await fetch(`${served.url}/api/search?q=pickup_coin_01`);
  const coin = ((await res.json()) as { hits: { id: string }[] }).hits[0].id;
  served.cli(["tag", coin, "retro"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

test("tagging an image with audio puts it in the audio tab without double-counting all or writing derived tags to tags.json", () => {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "unified_tags_drive.ts", "tagImageAudio", "tagImageAudio").done).toBe(true);
  const raw = JSON.parse(readFileSync(join(dirname(served.games), "home", ".config", "burk", "tags.json"), "utf8")) as Record<string, string[]>;
  const gemTags = raw["assets/pickup.zip!/Sprites/pickup_gem_blue.png"] ?? [];
  expect(gemTags).toContain("audio");
  expect(gemTags).not.toContain("image");
  expect(gemTags).not.toContain("sfx");
}, 60_000);

test("clicking tag-strip chips adds repeatable [tag ×] tokens composing with tabs and removing one keeps the rest", () => {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "unified_tags_drive.ts", "tagStripAndTokens", "tagStripAndTokens").done).toBe(true);
}, 60_000);

test("asset sidebar shows derived_tags as clickable read-only marks alongside removable owner tags", () => {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "unified_tags_drive.ts", "sidebarDerivedTags", "sidebarDerivedTags").done).toBe(true);
}, 60_000);
