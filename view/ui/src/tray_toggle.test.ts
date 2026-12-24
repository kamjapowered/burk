// x puts in the bag or takes out (docs/design.md): toggleSelection on a fake
// store, and the verb the button and the legend's x row say.
import { describe, expect, test } from "bun:test";
import { bagVerb, FOLDERS_KEY, SELECTION_KEY, selectedIDs, setFolder, toggleSelection } from "./tray";

function store(items: Record<string, string> = {}): Pick<Storage, "getItem" | "setItem"> & { items: Record<string, string> } {
  return {
    items,
    getItem: (k: string) => (k in items ? items[k] : null),
    setItem: (k: string, v: string) => {
      items[k] = String(v);
    },
  };
}

describe("toggleSelection", () => {
  test("puts an id the bag lacks at its end", () => {
    const s = store({ [SELECTION_KEY]: '["a"]' });
    expect(toggleSelection(s, "b")).toEqual(["a", "b"]);
    expect(selectedIDs(s)).toEqual(["a", "b"]);
  });

  test("takes out an id the bag holds, the others kept in order", () => {
    const s = store({ [SELECTION_KEY]: '["a","b","c"]' });
    expect(toggleSelection(s, "b")).toEqual(["a", "c"]);
    expect(selectedIDs(s)).toEqual(["a", "c"]);
  });

  test("taking out forgets the id's folder", () => {
    const s = store({ [SELECTION_KEY]: '["a"]' });
    setFolder(s, "a", "sprites/ui");
    expect(toggleSelection(s, "a")).toEqual([]);
    expect(JSON.parse(s.items[FOLDERS_KEY])).toEqual({});
  });

  test("twice is where it started", () => {
    const s = store();
    toggleSelection(s, "a");
    expect(toggleSelection(s, "a")).toEqual([]);
    expect(selectedIDs(s)).toEqual([]);
  });
});

describe("bagVerb", () => {
  test("says put in bag for an asset the bag lacks", () => {
    expect(bagVerb(false)).toBe("put in bag");
  });

  test("says take out for an asset the bag holds", () => {
    expect(bagVerb(true)).toBe("take out");
  });
});
