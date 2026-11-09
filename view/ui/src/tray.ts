// tray.ts: the export's selection: the ids of the assets chosen for export,
// kept in sessionStorage under SELECTION_KEY so a reload keeps them, each
// one's folder (FOLDERS_KEY) and the game chosen (GAME_KEY). the grid's x,
// the asset page and the pack page add to it; the export tray (/export)
// reads it, plans it and exports it.
import type { ExportPlan, ExportRequest, ExportStep } from "./api";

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

// FOLDERS_KEY is where each selected asset's folder lives in sessionStorage:
// a json object, id to folder inside the game's assets. an asset with none
// goes to its kind's folder.
export const FOLDERS_KEY = "burk.folders";

// GAME_KEY is where the game chosen in the tray's picker lives in
// sessionStorage: its name.
export const GAME_KEY = "burk.game";

// removeFromSelection removes id from the selection in store, and its
// folder, and returns the selection after it.
export function removeFromSelection(store: SelectionStore, id: string): string[] {
  throw new Error("todo");
}

// foldersOf is each selected asset's folder in store, by id: none when it
// holds nothing, or anything but a json object of strings.
export function foldersOf(store: Pick<Storage, "getItem">): Record<string, string> {
  throw new Error("todo");
}

// setFolder keeps folder as id's in store, trimmed; an empty one forgets
// it, so the asset goes to its kind's. it returns the folders after it.
export function setFolder(store: SelectionStore, id: string, folder: string): Record<string, string> {
  throw new Error("todo");
}

// chosenGame is the game kept in store when games lists it; "" when none
// is, so the tray asks for one and plans nothing.
export function chosenGame(store: Pick<Storage, "getItem">, games: string[]): string {
  throw new Error("todo");
}

// chooseGame keeps game as the one chosen in store.
export function chooseGame(store: SelectionStore, game: string): void {
  throw new Error("todo");
}

// exportRequestOf is POST /api/export's request for ids into game, in
// their order, each with its folder in folders as its to; one with none
// leaves to out.
export function exportRequestOf(game: string, ids: string[], folders: Record<string, string>, dryRun: boolean): ExportRequest {
  throw new Error("todo");
}

// stepText is what the tray says of a step, as burk export prints it:
// "new", "already there", or a conflict with whom the file belongs to.
export function stepText(s: ExportStep): string {
  throw new Error("todo");
}

// canExport says whether plan may run: it plans something and has no
// conflict, since a conflict refuses the whole export.
export function canExport(plan: ExportPlan): boolean {
  throw new Error("todo");
}
