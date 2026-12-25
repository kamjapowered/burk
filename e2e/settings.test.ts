// the settings view (decisions/0033 §9, docs/design.md) on harness.ts's
// served root, driven by settings_drive.ts at 1440×900. its config and cache
// are the temp home beside the games folder.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario(name: string): void {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "settings_drive.ts", name, name).done).toBe(true);
}

const home = () => join(dirname(served?.games ?? ""), "home");
const config = () => JSON.parse(readFileSync(join(home(), ".config", "burk", "config.json"), "utf8")) as { roots: string[]; games: string; theme?: string };

test("the settings slot opens /settings with no tabs: roots, games folder, theme and save, the cache actions in the sidebar", () => {
  scenario("layout");
}, 60_000);

test("a chosen theme applies at once and, once saved, stays on every view after a reload", () => {
  scenario("themes");
  expect(config().theme ?? "system").toBe("system");
}, 60_000);

test("a root is added and removed and the games folder changed, and save writes them to config.json", () => {
  scenario("roots");
  expect(config().roots).toEqual(["~/more-assets"]);
  expect(config().games).toBe("~/my-games");
}, 60_000);

test("rebuild index reads every pack again and says what it holds", () => {
  scenario("rebuild");
}, 60_000);

test("clear thumbnails empties the cache's thumbs folder and says how many it removed", () => {
  const dir = join(home(), ".cache", "burk", "thumbs");
  mkdirSync(dir, { recursive: true });
  for (const name of ["0000000a-1.png", "0000000b-2.png", "0000000c-3.png"]) writeFileSync(join(dir, name), name);
  scenario("thumbs");
  expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
}, 60_000);
