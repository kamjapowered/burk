// tray.ts: the export's selection: the ids of the assets chosen for export,
// kept in sessionStorage under SELECTION_KEY so a reload keeps them, each
// one's folder (FOLDERS_KEY) and the game chosen (GAME_KEY). x puts in or
// takes out (toggleSelection) on every screen but the export one, which
// (/export, tray_page.ts) reads it, plans it (tray_plan.ts) and exports it.
export {
  canExport,
  CHOOSE_LINE,
  CONFLICT_LINE,
  doneText,
  exportRequestOf,
  filesText,
  ownerText,
  planCounts,
  stepText,
  type PlanCounts,
} from "./tray_plan";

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

// togglePicked is x on many picked ids: when the bag lacks any of them,
// each it lacks goes in at its end, in the order given, the held ones
// staying where they are; when it holds them all, they all come out
// (removeFromSelection). it returns the selection after it.
export function togglePicked(store: SelectionStore, ids: string[]): string[] {
  const held = selectedIDs(store);
  const holds = new Set(held);
  const picked = [...new Set(ids)];
  if (!picked.every((id) => holds.has(id))) {
    const after = held.concat(picked.filter((id) => !holds.has(id)));
    store.setItem(SELECTION_KEY, JSON.stringify(after));
    return after;
  }
  const out = new Set(picked);
  const after = held.filter((id) => !out.has(id));
  store.setItem(SELECTION_KEY, JSON.stringify(after));
  const folders = foldersOf(store);
  if (picked.some((id) => id in folders)) {
    for (const id of picked) delete folders[id];
    store.setItem(FOLDERS_KEY, JSON.stringify(folders));
  }
  return after;
}

// bagVerb is what x does to an asset, as its button and the keys legend say.
export function bagVerb(inBag: boolean): string {
  return inBag ? "take out" : "put in bag";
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
  const ids = selectedIDs(store).filter((held) => held !== id);
  store.setItem(SELECTION_KEY, JSON.stringify(ids));
  const folders = foldersOf(store);
  if (id in folders) {
    delete folders[id];
    store.setItem(FOLDERS_KEY, JSON.stringify(folders));
  }
  return ids;
}

// emptySelection empties the selection in store and forgets its folders;
// the game chosen stays.
export function emptySelection(store: SelectionStore): void {
  store.setItem(SELECTION_KEY, "[]");
  store.setItem(FOLDERS_KEY, "{}");
}

// foldersOf is each selected asset's folder in store, by id: none when it
// holds nothing, or anything but a json object of strings.
export function foldersOf(store: Pick<Storage, "getItem">): Record<string, string> {
  const raw = store.getItem(FOLDERS_KEY);
  if (raw === null) return {};
  let held: unknown;
  try {
    held = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof held !== "object" || held === null || Array.isArray(held)) return {};
  const folders: Record<string, string> = {};
  for (const [id, folder] of Object.entries(held)) {
    if (typeof folder !== "string") return {};
    folders[id] = folder;
  }
  return folders;
}

// setFolder keeps folder as id's in store, trimmed; an empty one forgets
// it, so the asset goes to its kind's. it returns the folders after it.
export function setFolder(store: SelectionStore, id: string, folder: string): Record<string, string> {
  const folders = foldersOf(store);
  const trimmed = folder.trim();
  if (trimmed === "") delete folders[id];
  else folders[id] = trimmed;
  store.setItem(FOLDERS_KEY, JSON.stringify(folders));
  return folders;
}

// chosenGame is the game kept in store when games lists it; "" when none
// is, so the tray asks for one and plans nothing.
export function chosenGame(store: Pick<Storage, "getItem">, games: string[]): string {
  const game = store.getItem(GAME_KEY) ?? "";
  return games.includes(game) ? game : "";
}

// chooseGame keeps game as the one chosen in store.
export function chooseGame(store: SelectionStore, game: string): void {
  store.setItem(GAME_KEY, game);
}

