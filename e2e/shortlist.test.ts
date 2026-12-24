import { afterAll, beforeAll, expect, test } from "bun:test";
import { drive, serve, type Served } from "./harness";
import type { Report } from "./shortlist_drive";
import { dirname, join } from "node:path";
import { writeModels } from "./viewer3d_fixtures";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
  writeModels(join(dirname(served.games), "assets"));
  const res = await fetch(`${served.url}/api/search?q=door_open&limit=200`);
  const body = await res.json() as { hits: { id: string; path: string }[] };
  const id = (path: string) => {
    const hit = body.hits.find((item) => item.path === path);
    if (!hit) throw new Error(`fixture not indexed: ${path}`);
    return hit.id;
  };
  const image = id("Sprites/door_open.png");
  const wavs = await (await fetch(`${served.url}/api/search?q=theme_long&limit=50`)).json() as { hits: { id: string; path: string }[] };
  const wav = wavs.hits.find((item) => item.path === "Audio/theme_long.wav");
  if (!wav) throw new Error("fixture not indexed: Audio/theme_long.wav");
  const audio = wav.id;
  served.cli(["shortlist", "create", "doors", image, audio, "--note", "agent note"]);
  const models = await (await fetch(`${served.url}/api/search?pack=models3d&limit=200`)).json() as { hits: { id: string; path: string }[] };
  const modelID = (path: string) => { const hit = models.hits.find((item) => item.path === path); if (!hit) throw new Error(`missing model ${path}`); return hit.id; };
  const fonts = await (await fetch(`${served.url}/api/search?q=blocky&limit=200`)).json() as { hits: { id: string; path: string }[] };
  const font = fonts.hits.find((item) => item.path === "Fonts/blocky.ttf");
  if (!font) throw new Error("missing font");
  served.cli(["shortlist", "create", "previews", image, audio, font.id, modelID("clips.glb"), modelID("clips.fbx"), modelID("plain.obj")]);
  served.cli(["shortlist", "create", "old", image]);
  served.cli(["shortlist", "close", "old"]);
}, 120_000);

afterAll(async () => { await served?.stop(); });

for (const [scenario, description] of [
  ["list", "the bar links to the open shortlists and the closed toggle includes closed lists"],
  ["audition", "audition displays the note, ordered items, preview, facts and clickable keys"],
  ["previews", "image, audio, font, glb, fbx and unsupported previews use the shared viewer"],
  ["decisions", "keys persist decisions, send picked to the bag, and close disables decisions"],
] as const) {
  test(description, () => {
    if (!served) throw new Error("server did not start");
    const result = drive<Report>(served, "shortlist_drive.ts", scenario, scenario);
    expect(result.done).toBe(true);
  }, 60_000);
}
