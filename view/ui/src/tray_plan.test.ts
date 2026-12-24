// the export screen's words (docs/design.md, figma's export frames): the plan
// panel's counts and its one line, the bag's count, and what a row says of
// a conflict's owner.
import { describe, expect, test } from "bun:test";
import type { ExportPlan, ExportStep } from "./api";
import { CHOOSE_LINE, CONFLICT_LINE, doneText, filesText, ownerText, planCounts } from "./tray";

const step = (outcome: ExportStep["outcome"], owner?: string): ExportStep => ({
  outcome, file: "items/gem.png", id: "a1b2c3d4e5", pack: "assets/pickup.zip", path: "Sprites/gem.png",
  ...(owner === undefined ? {} : { owner }),
});
const plan = (...steps: ExportStep[]): ExportPlan => ({ game: "demo", dry_run: true, steps });

describe("the plan panel", () => {
  test("counts each outcome: new, already there, conflict", () => {
    expect(planCounts(plan(step("new"), step("already there"), step("conflict"), step("new")))).toEqual({ new: 2, there: 1, conflict: 1 });
  });

  test("an empty plan counts nothing", () => {
    expect(planCounts(plan())).toEqual({ new: 0, there: 0, conflict: 0 });
  });

  test("a conflict's one line says how to resolve it", () => {
    expect(CONFLICT_LINE).toBe("a conflict stops the export: give that file another folder, or remove it.");
  });

  test("with no game chosen the line asks for one", () => {
    expect(CHOOSE_LINE).toBe("choose a game");
  });

  test("done says how many files went into which game, and where they are listed", () => {
    expect(doneText(2, "kamawan")).toBe("exported 2 files into kamawan, listed in assets/burk.json.");
    expect(doneText(1, "demo")).toBe("exported 1 file into demo, listed in assets/burk.json.");
    expect(doneText(0, "demo")).toBe("exported 0 files into demo, listed in assets/burk.json.");
  });
});

describe("the bag's count", () => {
  test("is files, one file alone, with thousands grouped", () => {
    expect(filesText(1)).toBe("1 file");
    expect(filesText(3)).toBe("3 files");
    expect(filesText(1204)).toBe("1,204 files");
  });
});

describe("a row's conflict", () => {
  test("names the asset that owns the file, or says burk did not export it", () => {
    expect(ownerText(step("conflict", "assets/kenney.zip!/Sprites/roof.png"))).toBe("owned by assets/kenney.zip!/Sprites/roof.png");
    expect(ownerText(step("conflict"))).toBe("not exported by burk");
  });

  test("a step that is no conflict says nothing", () => {
    expect(ownerText(step("new"))).toBe("");
    expect(ownerText(step("already there"))).toBe("");
  });
});
