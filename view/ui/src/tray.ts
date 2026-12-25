// tray.ts: the bag in sessionStorage, so a reload keeps it: the ids of the
// assets chosen for export (SELECTION_KEY), the one folder they go to
// (FOLDER_KEY) and the game chosen (GAME_KEY). the sidebar puts in or takes
// out (toggleSelection); the selected tab (bag_selected.ts) reads it, plans
// it (tray_plan.ts) and exports it.
export { canExport, CHOOSE_LINE, doneText, ownerText } from "./tray_plan";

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

// toggleSelection puts id in the selection in store when it lacks it, else
// takes it out (removeFromSelection), and returns the selection after it.
export function toggleSelection(store: SelectionStore, id: string): string[] {
  return selectedIDs(store).includes(id) ? removeFromSelection(store, id) : addToSelection(store, id);
}

// bagVerb is what the sidebar's button does to an asset, as it says.
export function bagVerb(inBag: boolean): string {
  return inBag ? "take out" : "put in bag";
}

// FOLDER_KEY is where the bag's folder lives in sessionStorage: a folder
// inside the game's assets; with none, each asset goes to its kind's.
export const FOLDER_KEY = "burk.folder";

// GAME_KEY is where the game chosen lives in
// sessionStorage: its name.
export const GAME_KEY = "burk.game";

// removeFromSelection removes id from the selection in store and returns
// the selection after it.
export function removeFromSelection(store: SelectionStore, id: string): string[] {
  const ids = selectedIDs(store).filter((held) => held !== id);
  store.setItem(SELECTION_KEY, JSON.stringify(ids));
  return ids;
}

// emptySelection empties the selection in store; the game and folder stay.
export function emptySelection(store: SelectionStore): void {
  store.setItem(SELECTION_KEY, "[]");
}

// bagFolder is the bag's folder in store, "" when none is given.
export function bagFolder(store: Pick<Storage, "getItem">): string {
  return store.getItem(FOLDER_KEY) ?? "";
}

// setBagFolder keeps folder as the bag's in store, trimmed.
export function setBagFolder(store: SelectionStore, folder: string): void {
  store.setItem(FOLDER_KEY, folder.trim());
}

// chosenGame is the game kept in store when games lists it; "" when none
// is, so the bag asks for one and plans nothing.
export function chosenGame(store: Pick<Storage, "getItem">, games: string[]): string {
  const game = store.getItem(GAME_KEY) ?? "";
  return games.includes(game) ? game : "";
}

// chooseGame keeps game as the one chosen in store.
export function chooseGame(store: SelectionStore, game: string): void {
  store.setItem(GAME_KEY, game);
}

