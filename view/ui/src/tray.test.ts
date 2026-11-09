// the export's selection in sessionStorage, against a fake store: the asset
// page's "add to export" writes it, the tray reads it.
import { describe, expect, test } from "bun:test";
import { addToSelection, SELECTION_KEY, selectedIDs } from "./tray";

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

describe("the selection", () => {
  test("lives under burk.selection, where the tray reads it", () => {
    expect(SELECTION_KEY).toBe("burk.selection");
  });

  test("is empty when nothing was added", () => {
    expect(selectedIDs(store())).toEqual([]);
  });

  test("an added id is kept as a json list", () => {
    const s = store();
    expect(addToSelection(s, "a1b2c3d4e5")).toEqual(["a1b2c3d4e5"]);
    expect(JSON.parse(s.items[SELECTION_KEY])).toEqual(["a1b2c3d4e5"]);
    expect(selectedIDs(s)).toEqual(["a1b2c3d4e5"]);
  });

  test("keeps the order ids were added in, each once", () => {
    const s = store();
    addToSelection(s, "a");
    addToSelection(s, "b");
    expect(addToSelection(s, "a")).toEqual(["a", "b"]);
    expect(selectedIDs(s)).toEqual(["a", "b"]);
  });

  for (const [name, stored] of [
    ["not json", "a,b"],
    ["an object", '{"a":1}'],
    ["a list of numbers", "[1,2]"],
    ["null", "null"],
  ]) {
    test(`a stored value that is ${name} is no selection, and an add replaces it`, () => {
      const s = store({ [SELECTION_KEY]: stored });
      expect(selectedIDs(s)).toEqual([]);
      expect(addToSelection(s, "x")).toEqual(["x"]);
      expect(JSON.parse(s.items[SELECTION_KEY])).toEqual(["x"]);
    });
  }
});
