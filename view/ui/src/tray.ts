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
  const raw = store.getItem(SELECTION_KEY);
  if (raw === null) return [];
  let held: unknown;
  try {
    held = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(held) || !held.every((id): id is string => typeof id === "string")) return [];
  return held;
}

// addToSelection adds id to the selection in store, once, and returns the
// selection after it.
export function addToSelection(store: SelectionStore, id: string): string[] {
  const ids = selectedIDs(store);
  if (!ids.includes(id)) ids.push(id);
  store.setItem(SELECTION_KEY, JSON.stringify(ids));
  return ids;
}

// selectionText is what the header says of a selection of n assets.
export function selectionText(n: number): string {
  return n === 1 ? "1 to export" : `${n} to export`;
}
