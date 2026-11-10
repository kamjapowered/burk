// tray.ts: the export's selection: the ids of the assets chosen for export,
// kept in sessionStorage under SELECTION_KEY so a reload keeps them, each
// one's folder (FOLDERS_KEY) and the game chosen (GAME_KEY). the grid's x,
// the asset page and the pack page add to it; the export tray (/export)
// reads it, plans it and exports it.
import { asset, exportPlan, games, type Asset, type ExportPlan, type ExportRequest, type ExportStep, type Games } from "./api";
import { h } from "./dom";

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

// exportRequestOf is POST /api/export's request for ids into game, in
// their order, each with its folder in folders as its to; one with none
// leaves to out.
export function exportRequestOf(game: string, ids: string[], folders: Record<string, string>, dryRun: boolean): ExportRequest {
  const items = ids.map((id) => (folders[id] === undefined ? { id } : { id, to: folders[id] }));
  return { game, items, dry_run: dryRun };
}

// stepText is what the tray says of a step, as burk export prints it:
// "new", "already there", or a conflict with whom the file belongs to.
export function stepText(s: ExportStep): string {
  if (s.outcome !== "conflict") return s.outcome;
  return s.owner === undefined || s.owner === "" ? "conflict, not exported by burk" : `conflict, owned by ${s.owner}`;
}

// ownerText is what a row says beside a conflict's target: whom the file
// belongs to; "" for a step that is no conflict.
export function ownerText(s: ExportStep): string {
  void s;
  return "";
}

// PlanCounts are the plan panel's facts: how many steps of each outcome.
export interface PlanCounts {
  new: number;
  there: number; // already there
  conflict: number;
}

// planCounts counts plan's steps by outcome.
export function planCounts(plan: ExportPlan): PlanCounts {
  void plan;
  return { new: 0, there: 0, conflict: 0 };
}

// filesText is the main panel's count of the bag: "1 file", "3 files".
export function filesText(n: number): string {
  void n;
  return "";
}

// CONFLICT_LINE is the plan panel's one line while a conflict stops the export.
export const CONFLICT_LINE = "";

// CHOOSE_LINE is the plan panel's one line while no game is chosen.
export const CHOOSE_LINE = "";

// doneText is the plan panel's line once an export copied n files into game.
export function doneText(n: number, game: string): string {
  void n;
  void game;
  return "";
}

// canExport says whether plan may run: it plans something and has no
// conflict, since a conflict refuses the whole export.
export function canExport(plan: ExportPlan): boolean {
  return plan.steps.length > 0 && plan.steps.every((s) => s.outcome !== "conflict");
}

// TrayItem is one selected asset as the tray shows it: its id, and the
// asset when the index still holds it.
export interface TrayItem {
  id: string;
  asset: Asset | null;
}

// loadTray reads what the tray shows: each id in the bag as the index holds
// it (null once gone), and the games folder's games, or why they could not
// be read.
export async function loadTray(ids: string[]): Promise<[TrayItem[], Games | Error]> {
  const items = Promise.all(ids.map((id): Promise<TrayItem> => asset(id).then((a) => ({ id, asset: a }), () => ({ id, asset: null }))));
  const list = games().catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
  return Promise.all([items, list]);
}

// TrayPageOptions are what the tray reads and calls out to.
export interface TrayPageOptions {
  store: SelectionStore; // sessionStorage: the selection, folders and game
  changed: (ids: string[]) => void; // the selection after an item is removed
  follow: (path: string) => void; // an in-app link
}

// renderTrayPage is the export tray, section.tray: the game picker over
// list's games (or list's error), each item with its target and outcome as
// a dry run of POST /api/export plans them and its folder editable, and
// the export, enabled only while the plan may run. what the server refuses
// is said in .tray-message.
export function renderTrayPage(items: TrayItem[], list: Games | Error, opts: TrayPageOptions): HTMLElement {
  const store = opts.store;
  const message = h("p", { class: "tray-message" });
  const run = h("button", { type: "button", class: "export-run", disabled: "" }, "export");
  const picker = h("select", { class: "game-picker", "aria-label": "game" });
  const games = list instanceof Error ? [] : list.games;
  let game = chosenGame(store, games);
  picker.append(h("option", { value: "" }, games.length === 0 ? "no game" : "choose a game"));
  for (const g of games) picker.append(h("option", { value: g }, g));
  picker.value = game;
  const rows = new Map<string, { el: HTMLElement; target: HTMLElement; outcome: HTMLElement }>();
  const itemList = h("div", { class: "tray-items" });
  // planning counts the plans asked for: an answer for an older one is dropped.
  let planning = 0;

  const say = (text: string) => message.replaceChildren(text);
  const enable = (on: boolean) => {
    if (on) run.removeAttribute("disabled");
    else run.setAttribute("disabled", "");
  };
  const show = (plan: ExportPlan | null) => {
    const steps = new Map((plan?.steps ?? []).map((st) => [st.id, st]));
    for (const [id, row] of rows) {
      const st = steps.get(id);
      row.target.replaceChildren(st?.file ?? "");
      row.outcome.replaceChildren(st === undefined ? "" : stepText(st));
      row.outcome.setAttribute("class", st === undefined ? "outcome" : `outcome ${st.outcome.replace(" ", "-")}`);
    }
    enable(plan !== null && canExport(plan));
  };
  const ids = () => selectedIDs(store);
  // plan asks for the dry run of the tray as it is, then says note.
  const plan = (note = "") => {
    const mine = ++planning;
    if (game === "" || ids().length === 0) {
      show(null);
      say(list instanceof Error ? list.message : note);
      return;
    }
    exportPlan(exportRequestOf(game, ids(), foldersOf(store), true))
      .then((p) => {
        if (mine !== planning) return;
        show(p);
        say(note);
      })
      .catch((e: unknown) => {
        if (mine !== planning) return;
        show(null);
        say(e instanceof Error ? e.message : String(e));
      });
  };
  const exportNow = () => {
    enable(false);
    const mine = ++planning;
    exportPlan(exportRequestOf(game, ids(), foldersOf(store), false))
      .then((p) => {
        const copied = p.steps.filter((st) => st.outcome === "new").length;
        if (mine === planning) plan(`exported ${copied} ${copied === 1 ? "file" : "files"} into ${p.game}`);
      })
      .catch((e: unknown) => {
        if (mine !== planning) return;
        say(e instanceof Error ? e.message : String(e));
      });
  };

  picker.addEventListener("change", () => {
    game = picker.value;
    chooseGame(store, game);
    plan();
  });
  run.addEventListener("click", exportNow);
  const folders = foldersOf(store);
  for (const item of items) {
    const row = trayRow(item, folders[item.id] ?? "", {
      folder: (folder) => {
        setFolder(store, item.id, folder);
        plan();
      },
      remove: () => {
        opts.changed(removeFromSelection(store, item.id));
        rows.get(item.id)?.el.remove();
        rows.delete(item.id);
        plan();
      },
      follow: opts.follow,
    });
    rows.set(item.id, row);
    itemList.append(row.el);
  }
  plan();
  const where = list instanceof Error ? "" : list.folder;
  return h(
    "section",
    { class: "tray" },
    h("div", { class: "tray-game" }, h("label", {}, "game ", picker), h("span", { class: "tray-folder" }, where)),
    items.length === 0 ? h("p", { class: "tray-empty" }, "nothing to export: x on a tile, or add to export on an asset's page") : itemList,
    message,
    run,
  );
}

// trayRow is item's .tray-item[data-id]: its thumbnail when it is an image,
// its pack and path, its target and outcome, input.folder, sent on Enter or
// change, and button.remove.
function trayRow(
  item: TrayItem,
  folder: string,
  on: { folder: (folder: string) => void; remove: () => void; follow: (path: string) => void },
): { el: HTMLElement; target: HTMLElement; outcome: HTMLElement } {
  const a = item.asset;
  const target = h("span", { class: "target" });
  const outcome = h("span", { class: "outcome" });
  const input = h("input", { type: "text", class: "folder", placeholder: "its kind's folder", "aria-label": "folder" });
  input.value = folder;
  let sent = folder;
  const send = () => {
    if (input.value === sent) return;
    sent = input.value;
    on.folder(input.value);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") send();
  });
  input.addEventListener("change", send);
  const path = `/a/${encodeURIComponent(item.id)}`;
  const name = h("a", {
    class: "tray-name",
    href: path,
    onclick: (e: Event) => {
      e.preventDefault();
      on.follow(path);
    },
  }, a === null ? `${item.id}: gone from the index` : `${a.pack}!/${a.path}`);
  const thumb = a !== null && a.kind === "image" ? h("img", { src: `/thumb/${encodeURIComponent(a.id)}`, alt: "" }) : h("span", { class: "tray-kind" }, a?.kind ?? "");
  const remove = h("button", { type: "button", class: "remove", onclick: on.remove }, "remove");
  const el = h("div", { class: "tray-item", "data-id": item.id }, thumb, name, target, outcome, input, remove);
  return { el, target, outcome };
}
