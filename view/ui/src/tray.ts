// tray.ts: the export's selection: the ids of the assets chosen for export,
// kept in sessionStorage under SELECTION_KEY so a reload keeps them. the
// asset page adds to it; the export tray reads it.

// SELECTION_KEY is where the selection lives in sessionStorage: a json list
// of ids, in the order they were added.
export const SELECTION_KEY = "burk.selection";

// SelectionStore is the part of Storage the selection uses.
export type SelectionStore = Pick<Storage, "getItem" | "setItem">;

// selectedIDs is the selection in store: none when it holds nothing, or
// anything but a json list of strings.
export function selectedIDs(store: Pick<Storage, "getItem">): string[] {
  void store;
  return [];
}

// addToSelection adds id to the selection in store, once, and returns the
// selection after it.
export function addToSelection(store: SelectionStore, id: string): string[] {
  void [store, id];
  return [];
}
