// the pack page in a real browser (decisions/0009), on harness.ts's served
// root, driven by pack_drive.ts. run by just e2e, which sets BURK_CHROME.
// the scenarios share one serve and run in this file's order: open reads
// the candidates before licence confirms them.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Chipped, Licensed, Opened, Report, Tagged } from "./pack_drive";
import { drive, serve, type Served } from "./harness";

// gen's town pack, and the zip nested in it, its name in cp437 in the zip.
const townKey = "assets/town pack.zip";
const extrasKey = "assets/town pack.zip!/Extras (15ü).zip";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

// ran keeps each scenario's report: a scenario runs once, however many
// tests read it.
const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  const report = ran.get(name) ?? drive<Report>(served, "pack_drive.ts", name, name);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

function fact(facts: [string, string][], name: string): string | undefined {
  return facts.find(([k]) => k === name)?.[1];
}

test("a pack's page is /p/<key>, its key one escaped path segment", () => {
  const r = scenario<Opened>("open");
  expect(r.path).toBe(`/p/${encodeURIComponent(townKey)}`);
  expect(r.key).toBe(townKey);
}, 30_000);

test("the pack's facts are burk info's: key, name, kind, size, its assets by kind", () => {
  const r = scenario<Opened>("open");
  expect(r.facts.map(([k]) => k).slice(0, 5)).toEqual(["key", "name", "kind", "size", "assets"]);
  expect(fact(r.facts, "key")).toBe(townKey);
  expect(fact(r.facts, "name")).toBe(r.api.name);
  expect(fact(r.facts, "kind")).toBe("zip");
  expect(fact(r.facts, "size")).toBe(String(r.api.size));
  const assets = fact(r.facts, "assets") ?? "";
  expect(assets.startsWith(String(r.api.assets))).toBe(true);
  for (const [kind, n] of Object.entries(r.api.kinds)) expect(assets.includes(`${kind} ${n}`)).toBe(true);
}, 30_000);

test("the pack's grid is the search of the pack alone, its nested zip's assets included", () => {
  const r = scenario<Opened>("open");
  expect(r.packHits.length).toBe(6);
  expect(r.tiles).toEqual(r.packHits);
}, 30_000);

test("an unconfirmed pack shows its candidates ranked, each linked through /raw", () => {
  const r = scenario<Opened>("open");
  expect(r.candidates).toEqual(["Licence.md", "Docs/credits.txt"]);
  expect(r.candidateLinks).toEqual(r.candidateIDs.map((id) => `/raw/${id}`));
}, 30_000);

test("the packs nested in it are linked, and a nested key with spaces and a cp437 character opens", () => {
  const r = scenario<Opened>("open");
  expect(r.nested).toEqual([`/p/${encodeURIComponent(extrasKey)}`]);
  expect(r.nestedKey).toBe(extrasKey);
  expect(decodeURIComponent(r.nestedPath)).toBe(`/p/${extrasKey}`);
  expect(r.nestedPath.split("/")).toHaveLength(3);
  expect(fact(r.nestedFacts, "name")).toBe("Extras (15ü)");
  expect(r.nestedTiles).toHaveLength(2);
  expect(r.backKey).toBe(townKey);
  expect(r.reloadedKey).toBe(extrasKey);
}, 30_000);

test("confirming a candidate sends PUT /api/packs/<key>/licence as json and shows it confirmed, linked through /raw", () => {
  const r = scenario<Licensed>("licence");
  expect(r.confirm?.method).toBe("PUT");
  expect(r.confirm?.path).toBe(`/api/packs/${townKey}/licence`);
  expect(r.confirm?.segments).toBe(4);
  expect((r.confirm?.contentType ?? "").startsWith("application/json")).toBe(true);
  expect(r.confirm?.body).toEqual({ file: "Licence.md" });
  expect(r.confirm?.status).toBe(200);
  expect(r.fileID).not.toBe("");
  expect(r.fileHref).toBe(`/raw/${r.fileID}`);
  expect(r.fileText.includes("Licence.md")).toBe(true);
  expect(r.candidatesAfter).toBe(0);
  expect(r.reloadedHref).toBe(r.fileHref);
}, 30_000);

test("confirming no licence file with a label shows it, and a reload keeps it", () => {
  const r = scenario<Licensed>("licence");
  expect(r.none?.method).toBe("PUT");
  expect(r.none?.path).toBe(`/api/packs/${extrasKey}/licence`);
  expect(r.none?.segments).toBe(4);
  expect(r.none?.body).toEqual({ none: true, label: "CC0" });
  expect(r.none?.status).toBe(200);
  expect(r.noneText).not.toBe("");
  expect(r.labelText.includes("CC0")).toBe(true);
  expect(r.reloadedNone).toBe(true);
  expect(r.reloadedLabel.includes("CC0")).toBe(true);
}, 30_000);

test("the pack's tags are edited with PUT /api/packs/<key>/tags as json and shown", () => {
  const r = scenario<Tagged>("tags");
  expect(r.edit?.method).toBe("PUT");
  expect(r.edit?.path).toBe(`/api/packs/${townKey}/tags`);
  expect(r.edit?.segments).toBe(4);
  expect((r.edit?.contentType ?? "").startsWith("application/json")).toBe(true);
  expect(r.edit?.body).toEqual({ words: ["Medieval"] });
  expect(r.edit?.status).toBe(200);
  expect(r.packTags).toEqual(["medieval"]);
}, 30_000);

test("a tile of the pack opens its asset, which shows the pack's tag without a remove", () => {
  const r = scenario<Tagged>("tags");
  expect(r.assetPath).toBe(`/a/${r.roof}`);
  expect(r.assetTags).toEqual(["medieval"]);
  expect(r.assetTagButtons).toBe(0);
}, 30_000);

test("back from the asset returns to the pack page; the asset links its pack page; escape goes back too", () => {
  const r = scenario<Tagged>("tags");
  expect(r.backPath).toBe(`/p/${encodeURIComponent(townKey)}`);
  expect(r.backKey).toBe(townKey);
  expect(r.backTags).toEqual(["medieval"]);
  expect(r.packLink).toBe(`/p/${encodeURIComponent(townKey)}`);
  expect(r.linkedKey).toBe(townKey);
  expect(r.linkBackPath).toBe(`/a/${r.roof}`);
  expect(r.escapePath).toBe(`/p/${encodeURIComponent(townKey)}`);
}, 30_000);

test("a pack's tag opens the search filtered by it: a pressed tag chip in the bar, &tag= in the url", () => {
  const r = scenario<Chipped>("chip");
  const params = new URLSearchParams(r.tagURL.slice(r.tagURL.indexOf("?")));
  expect(r.tagURL.startsWith("/?")).toBe(true);
  expect(params.get("tag")).toBe("medieval");
  expect(params.get("q") ?? "").toBe("");
  expect(r.chip).toEqual(["medieval"]);
  expect(r.chipPressed).toEqual(["true"]);
  expect(r.tagHits.length).toBe(6);
  expect(r.tiles).toEqual(r.tagHits);
}, 30_000);

test("the tag chip filters the words searched like --tag, and a click clears it", () => {
  const r = scenario<Chipped>("chip");
  const roof = new URLSearchParams(r.roofURL.slice(r.roofURL.indexOf("?")));
  expect(roof.get("q")).toBe("roof");
  expect(roof.get("tag")).toBe("medieval");
  expect(r.roofTiles).toEqual([r.townRoof]);
  const cleared = new URLSearchParams(r.clearedURL.slice(r.clearedURL.indexOf("?")));
  expect(cleared.get("q")).toBe("roof");
  expect(cleared.has("tag")).toBe(false);
  expect(r.clearedChips).toBe(0);
  expect(r.roofHits.length).toBe(2);
  expect(r.clearedTiles).toEqual(r.roofHits);
}, 30_000);

test("a url with a tag loads with its chip and its filtered grid", () => {
  const r = scenario<Chipped>("chip");
  expect(r.loadedChip).toEqual(["medieval"]);
  expect(r.loadedTiles).toEqual([r.townRoof]);
}, 30_000);
