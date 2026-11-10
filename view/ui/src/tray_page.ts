// tray_page.ts: the export screen (/export, decisions/0013, 0018): the main
// panel (export the bag and its count, the game select and its folder, a
// row per asset in the bag, or the bag is empty) beside the side: the plan
// (its counts, its one line, export) and the keys. every change asks a dry
// run of POST /api/export; export runs only while the plan has no conflict.
import { asset, exportPlan, games, type ExportPlan, type Games, type Pack } from "./api";
import { keyHint, keyRow, panel } from "./components";
import { h } from "./dom";
import { field } from "./header";
import { chooseGame, chosenGame, emptySelection, foldersOf, removeFromSelection, selectedIDs, setFolder, type SelectionStore } from "./tray";
import { canExport, CHOOSE_LINE, CONFLICT_LINE, doneText, exportRequestOf, filesText, planCounts } from "./tray_plan";
import { trayRow, type TrayItem, type TrayRow } from "./tray_row";

export type { TrayItem } from "./tray_row";

// TRAY_KEYS are the keys that work on the export screen.
export const TRAY_KEYS: [string, string][] = [["esc", "back"]];

// Tray is what the export screen shows: each id in the bag as the index
// holds it (null once gone), the games folder's games (or why they could
// not be read), and each pack's name by key.
export interface Tray {
  items: TrayItem[];
  list: Games | Error;
  names: Map<string, string>;
}

// loadTray reads what the export screen shows of ids; listing is
// /api/packs, asked once by the app, for the packs' names.
export async function loadTray(ids: string[], listing: Promise<Pack[]>): Promise<Tray> {
  const items = Promise.all(ids.map((id): Promise<TrayItem> => asset(id).then((a) => ({ id, asset: a }), () => ({ id, asset: null }))));
  const list = games().catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
  const names = listing.then((ps) => new Map(ps.map((p) => [p.key, p.name])), () => new Map<string, string>());
  const [i, l, n] = await Promise.all([items, list, names]);
  return { items: i, list: l, names: n };
}

// TrayPageOptions are what the export screen reads and calls out to.
export interface TrayPageOptions {
  store: SelectionStore; // sessionStorage: the selection, folders and game
  changed: (ids: string[]) => void; // the selection after an item is removed
  follow: (path: string) => void; // an in-app link
}

// gameFolder is the folder the screen names: the chosen game's assets
// inside folder, the games folder itself while none is chosen.
export function gameFolder(folder: string, game: string): string {
  const base = folder.replace(/\/+$/, "");
  return game === "" ? folder : `${base}/${game}/assets`;
}

// renderTrayPage is the export screen, section.tray: the main panel and
// aside.side. what the server refuses goes to the plan's .tray-message.
export function renderTrayPage(tray: Tray, opts: TrayPageOptions): HTMLElement {
  const { items, list } = tray;
  const store = opts.store;
  const message = h("p", { class: "tray-message" });
  const facts = h("dl", { class: "facts" });
  const run = h("button", { type: "button", class: "export-run button frame pressable", disabled: "" }, "export");
  // emptyBag is shown only beside the done line: the bag just exported.
  const emptyBag = h("button", { type: "button", class: "empty-bag button frame pressable" }, "empty the bag");
  const planPanel = panel("plan", "plan", null, facts, message, run);
  const picker = h("select", { class: "game-picker", "aria-label": "game" });
  const games = list instanceof Error ? [] : list.games;
  let game = chosenGame(store, games);
  picker.append(h("option", { value: "" }, games.length === 0 ? "no game" : "choose a game"));
  for (const g of games) picker.append(h("option", { value: g }, g));
  picker.value = game;
  const folder = h("span", { class: "tray-folder" });
  const showFolder = () => folder.replaceChildren(list instanceof Error ? "" : gameFolder(list.folder, game));
  const count = h("span", { class: "count" });
  const rows = new Map<string, TrayRow>();
  const itemList = h("div", { class: "tray-items" });
  // planning counts the plans asked for: an answer for an older one is dropped.
  let planning = 0;

  const say = (text: string, cls = "") => {
    message.replaceChildren(text);
    message.setAttribute("class", cls === "" ? "tray-message" : `tray-message ${cls}`);
    if (cls === "done" && text !== "") planPanel.append(emptyBag);
    else emptyBag.remove();
  };
  // show draws plan on the rows and the plan panel, or no plan at all.
  const show = (plan: ExportPlan | null) => {
    const steps = new Map((plan?.steps ?? []).map((st) => [st.id, st]));
    for (const [id, row] of rows) row.show(steps.get(id));
    facts.replaceChildren();
    if (plan !== null) {
      const n = planCounts(plan);
      for (const [term, value] of [["new", n.new], ["already there", n.there], ["conflict", n.conflict]] as const) {
        facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, String(value))));
      }
    }
    const on = plan !== null && canExport(plan);
    run.disabled = !on;
    run.classList.toggle("primary", on);
  };
  const ids = () => selectedIDs(store);
  // exporting is true while an export is out: a change meanwhile is kept
  // in the store and planned once it answers, so its answer is never
  // dropped and export stays disabled until then.
  let exporting = false;
  // plan asks for the dry run of the bag as it is; note is the line of an
  // export just run (cls "done") or refused (cls ""), kept while the plan
  // after it shows, unless that plan has a conflict.
  const plan = (note = "", cls = "done") => {
    if (exporting) return;
    const mine = ++planning;
    if (list instanceof Error) {
      show(null);
      say(list.message);
      return;
    }
    if (game === "" || ids().length === 0) {
      show(null);
      say(game === "" && ids().length > 0 ? CHOOSE_LINE : "", "choose");
      return;
    }
    exportPlan(exportRequestOf(game, ids(), foldersOf(store), true))
      .then((p) => {
        if (mine !== planning) return;
        show(p);
        if (planCounts(p).conflict > 0) say(CONFLICT_LINE);
        else say(note, note === "" ? "" : cls);
      })
      .catch((e: unknown) => {
        if (mine !== planning) return;
        show(null);
        say(e instanceof Error ? e.message : String(e));
      });
  };
  const exportNow = () => {
    run.disabled = true;
    exporting = true;
    // a dry run still out is dropped: it would turn export back on.
    ++planning;
    exportPlan(exportRequestOf(game, ids(), foldersOf(store), false))
      .then((p) => {
        exporting = false;
        plan(doneText(p.steps.filter((st) => st.outcome === "new").length, p.game));
      })
      .catch((e: unknown) => {
        exporting = false;
        plan(e instanceof Error ? e.message : String(e), "");
      });
  };

  picker.addEventListener("change", () => {
    game = picker.value;
    chooseGame(store, game);
    showFolder();
    plan();
  });
  run.addEventListener("click", exportNow);
  emptyBag.addEventListener("click", () => {
    emptySelection(store);
    opts.changed([]);
    for (const row of rows.values()) row.el.remove();
    rows.clear();
    drawBody();
    plan();
  });
  const body = h("div", { class: "tray-body" });
  const drawBody = () => {
    const n = rows.size;
    if (n === 0) count.remove();
    else count.replaceChildren(filesText(n));
    body.replaceChildren(n === 0 ? h("div", { class: "tray-empty" }, h("h2", {}, "the bag is empty"), keyHint("x", "put in bag")) : itemList);
  };
  const folders = foldersOf(store);
  for (const item of items) {
    const row = trayRow(item, item.asset === null ? "" : (tray.names.get(item.asset.pack) ?? item.asset.pack), folders[item.id] ?? "", {
      folder: (f) => {
        setFolder(store, item.id, f);
        plan();
      },
      remove: () => {
        opts.changed(removeFromSelection(store, item.id));
        rows.get(item.id)?.el.remove();
        rows.delete(item.id);
        drawBody();
        plan();
      },
      follow: opts.follow,
    });
    rows.set(item.id, row);
    itemList.append(row.el);
  }
  const heading = h("div", { class: "heading" }, h("h2", {}, "export the bag"), count);
  drawBody();
  showFolder();
  plan();
  const main = h(
    "div",
    { class: "panel frame" },
    heading,
    h("div", { class: "tray-game" }, field("game", picker, h("span", { class: "field-arrow", "aria-hidden": "true" }, "▾")), folder),
    body,
  );
  const side = h(
    "aside",
    { class: "side" },
    planPanel,
    panel("keys", "keys", null, ...TRAY_KEYS.map(([k, d]) => keyRow(k, d))),
  );
  return h("section", { class: "tray" }, main, side);
}
