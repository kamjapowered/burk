// the bag's selected tab (decisions/0033 §8, docs/design.md) on harness.ts's
// served root, driven by bag_selected_drive.ts at 1440×900; bag_page.ts holds
// the contract. every export goes into a temp game. screenshots go under
// e2e/shots/m22.3-live/ for the reviewer to set beside e2e/shots/m22.3-figma/.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;
// stray is a file at the gem's target that burk did not export.
const stray = "not exported by burk";

async function idOf(words: string, path: string): Promise<string> {
  const res = await fetch(`${served?.url}/api/search?q=${words}&limit=200`);
  const hit = ((await res.json()) as { hits: { id: string; path: string }[] }).hits.find((h) => h.path === path);
  if (hit === undefined) throw new Error(`no ${path}`);
  return hit.id;
}

beforeAll(async () => {
  served = await serve();
  mkdirSync(join(import.meta.dir, "shots", "m22.3-live"), { recursive: true });
  mkdirSync(join(served.games, "busy"), { recursive: true });
  served.cli(["export", "demo", await idOf("pickup_chest", "Sprites/pickup_chest.png"), "--to", "items"]);
  mkdirSync(join(served.games, "stray", "assets", "items"), { recursive: true });
  writeFileSync(join(served.games, "stray", "assets", "items", "pickup_gem_blue.png"), stray);
  served.cli(["shortlist", "create", "picks", await idOf("door_open", "Sprites/door_open.png"), await idOf("rain", "rain.wav")]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function scenario(name: string): void {
  if (served === null) throw new Error("burk serve did not start");
  expect(drive<{ errors: string[]; failure: string; done: boolean }>(served, "bag_selected_drive.ts", name, name).done).toBe(true);
}

test("the bag slot opens /bag, its tabs selected and to review over the three zones; /export and /shortlists route into them", () => {
  scenario("layout");
}, 60_000);

test("selected rows are a 40 px thumbnail, name, path, new or in game and ×; the sidebar holds game, one folder, the counts, export and empty bag", () => {
  scenario("rows");
}, 60_000);

test("one folder for the whole bag is planned, kept and exported; the packs' bytes land in the game and its manifest", async () => {
  scenario("exporting");
  const assets = join(served?.games ?? "", "other", "assets");
  for (const [words, name] of [["pickup_heart", "pickup_heart.png"], ["pickup_chest", "pickup_chest.png"], ["pickup_gem_blue", "pickup_gem_blue.png"]]) {
    const raw = await (await fetch(`${served?.url}/raw/${await idOf(words, `Sprites/${name}`)}`)).arrayBuffer();
    expect(new Uint8Array(readFileSync(join(assets, "sfx", name)))).toEqual(new Uint8Array(raw));
  }
  const doc = JSON.parse(readFileSync(join(assets, "burk.json"), "utf8")) as { files: { file: string }[] };
  for (const name of ["pickup_chest.png", "pickup_gem_blue.png", "pickup_heart.png"]) {
    expect(doc.files.map((f) => f.file)).toContain(`sfx/${name}`);
  }
  expect(readFileSync(join(assets, "burk.md"), "utf8")).toContain("sfx/pickup_heart.png");
}, 60_000);

test("a folder of a reserved name or one climbing out is refused, said in the sidebar, and blocks the export", () => {
  scenario("refused");
}, 60_000);

test("a conflict is marked, its owner said, and blocks the export until the folder or the row changes; nothing is written", () => {
  scenario("conflict");
  expect(readFileSync(join(served?.games ?? "", "stray", "assets", "items", "pickup_gem_blue.png"), "utf8")).toBe(stray);
}, 60_000);

test("while an export is out a changed folder neither drops its answer nor turns export back on", () => {
  scenario("busy");
}, 60_000);
