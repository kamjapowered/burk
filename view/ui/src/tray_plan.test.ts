// the selected tab's words (tray.ts) that no screen check reads: the line
// with no game, the done line, and a conflict's owner.
import { describe, expect, test } from "bun:test";
import type { ExportStep } from "./api";
import { CHOOSE_LINE, doneText, ownerText } from "./tray";
import { exportRequestOf } from "./tray_plan";

const step = (outcome: ExportStep["outcome"], owner?: string): ExportStep => ({
  outcome, file: "items/gem.png", id: "a1b2c3d4e5", pack: "assets/pickup.zip", path: "Sprites/gem.png",
  ...(owner === undefined ? {} : { owner }),
});

test("a request says whether to trim, planning or exporting", () => {
  expect(exportRequestOf("demo", ["a"], "", true, true)).toEqual({ game: "demo", items: [{ id: "a" }], dry_run: true, trim: true });
  expect(exportRequestOf("demo", ["a"], "sfx", false, false)).toEqual({ game: "demo", items: [{ id: "a", to: "sfx" }], dry_run: false, trim: false });
});

describe("the sidebar's line", () => {
  test("with no game chosen asks for one", () => {
    expect(CHOOSE_LINE).toBe("choose a game");
  });

  test("done says how many files went into which game, and where they are listed", () => {
    expect(doneText(2, "kamawan")).toBe("exported 2 files into kamawan, listed in assets/burk.json.");
    expect(doneText(1, "demo")).toBe("exported 1 file into demo, listed in assets/burk.json.");
  });
});

describe("a row's conflict", () => {
  test("names the asset that owns the file, or says burk did not export it", () => {
    expect(ownerText(step("conflict", "assets/kenney.zip!/Sprites/roof.png"))).toBe("owned by assets/kenney.zip!/Sprites/roof.png");
    expect(ownerText(step("conflict"))).toBe("not exported by burk");
  });

  test("says the trim mode differs when the file is the asset's own", () => {
    expect(ownerText(step("conflict", "assets/pickup.zip!/Sprites/gem.png"))).toBe("different trim mode");
  });

  test("a step that is no conflict says nothing", () => {
    expect(ownerText(step("new"))).toBe("");
    expect(ownerText(step("already there"))).toBe("");
  });
});
