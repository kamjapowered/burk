// the bag's state in sessionStorage, against a fake store: the selection kept
// across a reload, an item removed, the game chosen; and whether a plan may run.
import { describe, expect, test } from "bun:test";
import type { ExportPlan, ExportStep } from "./api";
import {
  addToSelection,
  canExport,
  chooseGame,
  chosenGame,
  GAME_KEY,
  removeFromSelection,
  SELECTION_KEY,
  selectedIDs,
} from "./tray";

// store is a fake sessionStorage holding items.
function store(items: Record<string, string> = {}): Pick<Storage, "getItem" | "setItem"> & { items: Record<string, string> } {
  return {
    items,
    getItem: (k: string) => (k in items ? items[k] : null),
    setItem: (k: string, v: string) => {
      items[k] = String(v);
    },
  };
}

// reloaded is a fresh store over what s kept: a reload's sessionStorage.
function reloaded(s: { items: Record<string, string> }): ReturnType<typeof store> {
  return store({ ...s.items });
}

describe("the selection survives a reload", () => {
  test("what was added is selected in a store holding what the first kept", () => {
    const s = store();
    addToSelection(s, "a");
    addToSelection(s, "b");
    expect(selectedIDs(reloaded(s))).toEqual(["a", "b"]);
  });

  test("the game chosen is kept too", () => {
    const s = store();
    chooseGame(s, "demo");
    expect(s.items[GAME_KEY]).toBe("demo");
    expect(chosenGame(reloaded(s), ["demo", "other"])).toBe("demo");
  });
});

describe("an item is removed", () => {
  test("removing an id leaves the rest in their order", () => {
    const s = store();
    for (const id of ["a", "b", "c"]) addToSelection(s, id);
    expect(removeFromSelection(s, "b")).toEqual(["a", "c"]);
    expect(selectedIDs(reloaded(s))).toEqual(["a", "c"]);
  });

  test("removing an id not selected changes nothing", () => {
    const s = store();
    addToSelection(s, "a");
    expect(removeFromSelection(s, "z")).toEqual(["a"]);
  });

});

describe("the game picker", () => {
  test("no game chosen is none: the tray plans nothing until one is", () => {
    expect(chosenGame(store(), ["demo", "other"])).toBe("");
  });

  test("a game kept that is no longer listed is none", () => {
    expect(chosenGame(store({ [GAME_KEY]: "gone" }), ["demo"])).toBe("");
  });
});

describe("the plan", () => {
  const step = (outcome: ExportStep["outcome"], owner?: string): ExportStep => ({
    outcome, file: "images/door.png", id: "a1b2c3d4e5", pack: "assets/other.zip", path: "door.png",
    ...(owner === undefined ? {} : { owner }),
  });
  const plan = (...steps: ExportStep[]): ExportPlan => ({ game: "demo", dry_run: true, steps });

  test("a plan of new and already there may run", () => {
    expect(canExport(plan(step("new"), step("already there")))).toBe(true);
  });

  test("a plan with a conflict may not: it refuses the whole export", () => {
    expect(canExport(plan(step("new"), step("conflict", "assets/kenney.zip!/Sprites/door.png")))).toBe(false);
  });

  test("an empty plan may not", () => {
    expect(canExport(plan())).toBe(false);
  });
});
