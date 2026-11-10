// x on many picked (togglePicked): when the bag lacks any of them, those it
// lacks go in at its end in the grid's order; when it holds them all, they
// all come out. on a fake store.
import { describe, expect, test } from "bun:test";
import { FOLDERS_KEY, SELECTION_KEY, selectedIDs, setFolder, togglePicked } from "./tray";

function store(items: Record<string, string> = {}): Pick<Storage, "getItem" | "setItem"> & { items: Record<string, string> } {
  return {
    items,
    getItem: (k: string) => (k in items ? items[k] : null),
    setItem: (k: string, v: string) => {
      items[k] = String(v);
    },
  };
}

describe("togglePicked", () => {
  test("none in the bag: all go in at its end, in the order given", () => {
    const s = store({ [SELECTION_KEY]: '["z"]' });
    expect(togglePicked(s, ["c", "a", "b"])).toEqual(["z", "c", "a", "b"]);
    expect(selectedIDs(s)).toEqual(["z", "c", "a", "b"]);
  });

  test("some in, some out: those out go in at the end, those in stay where they are", () => {
    const s = store({ [SELECTION_KEY]: '["b","z"]' });
    expect(togglePicked(s, ["a", "b", "c"])).toEqual(["b", "z", "a", "c"]);
    expect(selectedIDs(s)).toEqual(["b", "z", "a", "c"]);
  });

  test("all in the bag: all come out, the rest kept in order, their folders forgotten", () => {
    const s = store({ [SELECTION_KEY]: '["a","z","b"]' });
    setFolder(s, "a", "sprites");
    setFolder(s, "z", "sfx");
    expect(togglePicked(s, ["a", "b"])).toEqual(["z"]);
    expect(selectedIDs(s)).toEqual(["z"]);
    expect(JSON.parse(s.items[FOLDERS_KEY])).toEqual({ z: "sfx" });
  });

  test("twice from none in is where it started", () => {
    const s = store({ [SELECTION_KEY]: '["z"]' });
    togglePicked(s, ["a", "b"]);
    expect(togglePicked(s, ["a", "b"])).toEqual(["z"]);
  });

  test("an id given twice goes in once", () => {
    const s = store();
    expect(togglePicked(s, ["a", "a", "b"])).toEqual(["a", "b"]);
  });

  test("one id is x on it: in, then out", () => {
    const s = store();
    expect(togglePicked(s, ["a"])).toEqual(["a"]);
    expect(togglePicked(s, ["a"])).toEqual([]);
  });
});
