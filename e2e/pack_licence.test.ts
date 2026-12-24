// the pack page's licence as one form in a real browser (decisions/0013,
// 0009, docs/design.md), on harness.ts's served root, driven by
// pack_licence_drive.ts at the figma frames' size: page "4 · screens",
// section pack. the candidates and "no licence file" as radios, show all
// past three, the label, one confirm; the confirmed state. behaviour and
// structure, never pixels. the shots scenario writes a screenshot per pack
// frame, light and dark, under e2e/shots/ for the reviewer to set beside
// figma. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Formed, Report, Shotted } from "./pack_licence_drive";
import type { Choice } from "./pack_page";
import { drive, serve, type Served } from "./harness";

const frames = join(import.meta.dir, "shots");

let served: Served | null = null;

// as figma's frames: the unconfirmed pack tagged, the confirmed one
// labelled CC0.
beforeAll(async () => {
  served = await serve();
  served.cli(["tag", "assets/meadow.zip", "cozy"]);
  served.cli(["licence", "assets/pickup.zip", "--file", "License.txt", "--label", "CC0"]);
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

const ran = new Map<string, Report>();

function scenario<R>(name: string): R {
  if (served === null) throw new Error("burk serve did not start");
  mkdirSync(frames, { recursive: true });
  const report = ran.get(name) ?? drive<Report>(served, "pack_licence_drive.ts", name, name, frames);
  ran.set(name, report);
  expect(report.result).not.toBeNull();
  return report.result as R;
}

// files are the choices' data-files, "" for no licence file.
function files(choices: Choice[]): string[] {
  return choices.map((c) => (c.none ? "" : c.file));
}

test("not confirmed: the mark, the question, a radio per candidate best first, no licence file the last", () => {
  const r = scenario<Formed>("form");
  const f = r.meadow;
  expect(r.meadowCandidates).toEqual(["License.txt", "COPYING", "terms.pdf", "Docs/credits.txt", "Docs/readme.md"]);
  expect(f.heading).toBe("licence");
  expect(f.mark).toEqual({ text: "not confirmed", frame: true });
  expect(f.question).toBe("which file is the licence?");
  expect(files(f.choices)).toEqual(["License.txt", "COPYING", "terms.pdf", ""]);
  expect(f.choices.every((c) => c.radio)).toBe(true);
  expect(f.choices.map((c) => c.text)).toEqual(["License.txt", "COPYING", "terms.pdf", "no licence file"]);
  expect(f.choices.slice(0, 3).map((c) => c.href)).toEqual(["License.txt", "COPYING", "terms.pdf"].map((c) => `/raw/${r.meadowIDs[c]}`));
}, 60_000);

test("the best candidate is the one checked first; with no candidate, no licence file", () => {
  const r = scenario<Formed>("form");
  expect(r.meadow.choices.map((c) => c.checked)).toEqual([true, false, false, false]);
  expect(r.sounds.choices.map((c) => [c.none, c.checked])).toEqual([[true, true]]);
}, 60_000);

test("show all n past the first three: it draws the rest before no licence file, then goes", () => {
  const r = scenario<Formed>("form");
  expect(r.meadow.showAll).toBe("show all 5");
  expect(files(r.shown.choices)).toEqual([...r.meadowCandidates, ""]);
  expect(r.shown.choices.every((c) => c.radio)).toBe(true);
  expect(r.shown.showAll).toBe("");
  expect(r.sounds.showAll).toBe("");
}, 60_000);

test("the form ends with the label field and one confirm, the primary button", () => {
  const r = scenario<Formed>("form");
  for (const f of [r.meadow, r.sounds, r.picked]) {
    expect(f.label).toEqual({ label: "label", input: true });
    expect(f.confirms).toEqual([{ text: "confirm", primary: true, pressable: true }]);
  }
}, 60_000);

test("a pack with no licence file has the question and no licence file alone, nothing to show all", () => {
  const r = scenario<Formed>("form");
  expect(r.sounds.mark).toEqual({ text: "not confirmed", frame: true });
  expect(r.sounds.question).toBe("which file is the licence?");
  expect(files(r.sounds.choices)).toEqual([""]);
  expect(r.sounds.choices[0]?.text).toBe("no licence file");
}, 60_000);

test("confirm sends the picked radio and the label as one PUT /api/packs/<key>/licence", () => {
  const r = scenario<Formed>("form");
  expect(r.kenneyCandidates).toEqual(["License.txt", "Docs/readme.md"]);
  expect(r.picked.choices.filter((c) => c.checked).map((c) => c.file)).toEqual(["Docs/readme.md"]);
  expect(r.confirm?.method).toBe("PUT");
  expect(r.confirm?.path).toBe("/api/packs/assets/kenney.zip/licence");
  expect((r.confirm?.contentType ?? "").startsWith("application/json")).toBe(true);
  expect(r.confirm?.body).toEqual({ file: "Docs/readme.md", label: "CC0 kenney" });
  expect(r.confirm?.status).toBe(200);
}, 60_000);

test("confirmed: the file, a link through /raw, and the label; no form, no mark; a reload keeps it", () => {
  const r = scenario<Formed>("form");
  for (const f of [r.confirmed, r.reloaded]) {
    expect(f.heading).toBe("licence");
    expect(f.facts).toEqual([["file", "Docs/readme.md"], ["label", "CC0 kenney"]]);
    expect(f.fileHref).toBe(`/raw/${r.kenneyIDs["Docs/readme.md"]}`);
    expect(f.mark).toBeNull();
    expect(f.choices).toEqual([]);
    expect(f.confirms).toEqual([]);
    expect(f.label).toBeNull();
  }
}, 60_000);

// pngSize reads a png's width and height from its ihdr.
function pngSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test("light and dark: a screenshot per pack frame under e2e/shots/, each mode on its tokens", () => {
  const r = scenario<Shotted>("shots");
  const names = ["licence not confirmed", "licence confirmed", "no licence file"];
  expect(r.shots.map((s) => s.frame)).toEqual([
    ...names.map((n) => `burk / light / pack · ${n}`),
    ...names.map((n) => `burk / dark / pack · ${n}`),
  ]);
  for (const s of r.shots) {
    expect(s.file).toBe(join(frames, s.frame.replace(/ · | \/ /g, "-").replace(/ /g, "-") + ".png"));
    expect(pngSize(s.file)).toEqual([1440, 900]);
    const light = s.frame.includes("/ light /");
    // surface and bg of decisions/0013, light then dark (foundations.test.ts).
    expect({ frame: s.frame, bar: s.barBackground, body: s.bodyBackground }).toEqual({
      frame: s.frame,
      bar: light ? "rgb(247, 242, 232)" : "rgb(33, 30, 27)",
      body: light ? "rgb(235, 227, 211)" : "rgb(22, 20, 18)",
    });
  }
}, 90_000);
