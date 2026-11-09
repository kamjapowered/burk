// the export tray's state in sessionStorage, against a fake store: the
// selection kept across a reload, an item removed, each item's folder, the
// game chosen; and the plan as the tray reads it.
import { describe, expect, test } from "bun:test";
import type { ExportPlan, ExportStep } from "./api";
import {
  addToSelection,
  canExport,
  chooseGame,
  chosenGame,
  exportRequestOf,
  FOLDERS_KEY,
  foldersOf,
  GAME_KEY,
  removeFromSelection,
  SELECTION_KEY,
  selectedIDs,
  setFolder,
  stepText,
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

  test("each item's folder is kept too", () => {
    const s = store();
    addToSelection(s, "a");
    setFolder(s, "a", "sfx/ui");
    expect(foldersOf(reloaded(s))).toEqual({ a: "sfx/ui" });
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

  test("removing an id forgets its folder", () => {
    const s = store();
    addToSelection(s, "a");
    addToSelection(s, "b");
    setFolder(s, "a", "sfx");
    setFolder(s, "b", "props");
    removeFromSelection(s, "a");
    expect(foldersOf(s)).toEqual({ b: "props" });
  });

  test("removing an id not selected changes nothing", () => {
    const s = store();
    addToSelection(s, "a");
    expect(removeFromSelection(s, "z")).toEqual(["a"]);
  });

  test("an id removed then added again comes last, in its kind's folder", () => {
    const s = store();
    addToSelection(s, "a");
    addToSelection(s, "b");
    setFolder(s, "a", "sfx");
    removeFromSelection(s, "a");
    expect(addToSelection(s, "a")).toEqual(["b", "a"]);
    expect(foldersOf(s)).toEqual({});
  });
});

describe("each item's folder", () => {
  test("lives under burk.folders as a json object by id", () => {
    const s = store();
    setFolder(s, "a", "sfx");
    expect(FOLDERS_KEY).toBe("burk.folders");
    expect(JSON.parse(s.items[FOLDERS_KEY])).toEqual({ a: "sfx" });
  });

  test("is trimmed", () => {
    const s = store();
    expect(setFolder(s, "a", "  sfx/ui ")).toEqual({ a: "sfx/ui" });
  });

  test("an empty folder forgets it: its kind's", () => {
    const s = store();
    setFolder(s, "a", "sfx");
    expect(setFolder(s, "a", " ")).toEqual({});
  });

  test("is kept as typed, even one the server refuses: the plan says why", () => {
    const s = store();
    expect(setFolder(s, "a", "../up")).toEqual({ a: "../up" });
    expect(setFolder(s, "b", "burk.json")).toEqual({ a: "../up", b: "burk.json" });
  });

  for (const [name, stored] of [
    ["not json", "sfx"],
    ["a list", '["sfx"]'],
    ["an object of numbers", '{"a":1}'],
    ["null", "null"],
  ]) {
    test(`a stored value that is ${name} is no folders`, () => {
      expect(foldersOf(store({ [FOLDERS_KEY]: stored }))).toEqual({});
    });
  }
});

describe("the game picker", () => {
  test("no game chosen is none: the tray plans nothing until one is", () => {
    expect(chosenGame(store(), ["demo", "other"])).toBe("");
  });

  test("a game kept that is no longer listed is none", () => {
    expect(chosenGame(store({ [GAME_KEY]: "gone" }), ["demo"])).toBe("");
  });
});

describe("the export request", () => {
  test("is the ids in their order, each with its folder as to", () => {
    expect(exportRequestOf("demo", ["a", "b", "c"], { b: "sfx", z: "props" }, true)).toEqual({
      game: "demo",
      items: [{ id: "a" }, { id: "b", to: "sfx" }, { id: "c" }],
      dry_run: true,
    });
  });

  test("a real export says dry_run false", () => {
    expect(exportRequestOf("demo", ["a"], {}, false)).toEqual({ game: "demo", items: [{ id: "a" }], dry_run: false });
  });
});

describe("the plan", () => {
  const step = (outcome: ExportStep["outcome"], owner?: string): ExportStep => ({
    outcome, file: "images/door.png", id: "a1b2c3d4e5", pack: "assets/other.zip", path: "door.png",
    ...(owner === undefined ? {} : { owner }),
  });
  const plan = (...steps: ExportStep[]): ExportPlan => ({ game: "demo", dry_run: true, steps });

  test("each step says what burk export prints of it", () => {
    expect(stepText(step("new"))).toBe("new");
    expect(stepText(step("already there"))).toBe("already there");
    expect(stepText(step("conflict", "assets/kenney.zip!/Sprites/door.png"))).toBe("conflict, owned by assets/kenney.zip!/Sprites/door.png");
    expect(stepText(step("conflict"))).toBe("conflict, not exported by burk");
  });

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
