// bag_selected.ts: the bag's selected tab (decisions/0033 §8): a row per
// asset in the bag (tray_row.ts), beside the game, the folder, the plan's
// counts and its one line, export and empty bag. every change asks a dry
// run of POST /api/export; export runs only on that dry run's answer, while
// it has no conflict. the row clicked last is selected, else the first.
import { asset, exportPlan, games, type ExportPlan, type Games } from "./api";
import { numberText } from "./bar";
import { button } from "./components";
import { h } from "./dom";
import { dropdown } from "./dropdown";
import { sidebar } from "./side";
import { RESULTS_ID } from "./tabs";
import { bagFolder, chooseGame, chosenGame, emptySelection, removeFromSelection, selectedIDs, setBagFolder, type SelectionStore } from "./tray";
import { canExport, CHOOSE_LINE, CONFLICT_LINE, doneText, exportRequestOf, MODE_LINE, otherMode, planCounts } from "./tray_plan";
import { trayRow, type TrayItem, type TrayRow } from "./tray_row";
import type { TrimDefault } from "./trim_default";

// SelectedOptions are what the tab reads and calls out to.
export interface SelectedOptions {
  store: SelectionStore; // sessionStorage: the selection, folder and game
  changed: (ids: string[]) => void; // the selection after a row is removed
  // an in-app link, a failure, and the saved strip_audio_silence
  inspecting: { follow: (path: string) => void; failed: (text: string) => void; trim?: TrimDefault };
}

// Selected is the tab's zones; show reads the bag and the games again.
export interface Selected {
  readonly panel: HTMLElement;
  readonly side: HTMLElement;
  show(): Promise<void>;
  showBag(): void; // the bag changed: its rows and plan are read again, unless they are of it
}

const textOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function readItem(id: string): Promise<TrayItem> {
  return { id, asset: await asset(id).catch(() => null) };
}

export function createSelected(opts: SelectedOptions): Selected {
  const { store } = opts;
  const count = h("h2", { class: "count" });
  const list = h("div", { class: "tray-items" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, count, list);
  const picker = dropdown({ label: "game", options: [], onChange: (value) => {
    game = value;
    chooseGame(store, game);
    drawPath();
    plan();
  } });
  const gamePath = h("p", { class: "tray-path" });
  const folder = h("input", { type: "text", "aria-label": "folder", placeholder: "by kind" });
  // trimming is strip silence: the saved default until pressed here.
  let trimming = opts.inspecting.trim?.on() ?? false;
  let trimDB = opts.inspecting.trim?.db();
  const strip = button("tray-trim", "strip silence", () => {
    useTrim(!trimming);
  });
  strip.setAttribute("aria-pressed", String(trimming));
  const facts = h("dl", { class: "tray-facts" });
  const message = h("p", { class: "tray-message" });
  const run = button("export-run primary", "export", exportNow);
  const empty = button("empty-bag", "empty bag", () => {
    emptySelection(store);
    rows.clear();
    opts.changed([]);
    drawRows();
    plan();
  });
  const side = sidebar();
  side.append(h("section", { class: "tray" },
    h("div", { class: "tray-field" }, h("span", {}, "game"), picker.element),
    gamePath,
    h("label", { class: "tray-field" }, h("span", {}, "folder"), h("span", { class: "field frame" }, folder)),
    strip,
    facts,
    message,
    h("div", { class: "tray-actions" }, run, empty),
  ));

  const rows = new Map<string, TrayRow>();
  // held is /api/games's answer, or why it failed; null until it is read.
  let held: Games | Error | null = null;
  const missingGames = () => held instanceof Error && held.message.includes("no games folder");
  let game = "";
  // selected is the id of the row selected, "" with no rows.
  let selected = "";
  let showing = 0;
  // planning counts the plans asked for: an answer for an older one is dropped.
  let planning = 0;
  // exporting is true while an export is out: a change meanwhile is kept in
  // the store and planned once it answers, so its answer is never dropped
  // and export stays disabled until then.
  let exporting = false;

  function useTrim(on: boolean, db = trimDB): void {
    if (on === trimming && db === trimDB) return;
    trimming = on;
    trimDB = db;
    strip.setAttribute("aria-pressed", String(on));
    // the marks are of the other mode.
    draw(null);
    plan();
  }
  opts.inspecting.trim?.watch(useTrim);

  function say(text: string, cls = ""): void {
    message.replaceChildren(text);
    message.setAttribute("class", `tray-message ${cls}`.trim());
  }

  function drawRows(): void {
    const n = selectedIDs(store).length;
    count.replaceChildren(`${numberText(n)} selected`);
    empty.disabled = n === 0;
    list.replaceChildren(...(n === 0 ? [h("p", { class: "nothing" }, "the bag is empty")] : [...rows.values()].map((r) => r.el)));
    select(rows.has(selected) ? selected : (rows.keys().next().value ?? ""));
  }

  function select(id: string): void {
    selected = id;
    for (const [each, row] of rows) row.select(each === id);
  }

  function drawGames(): void {
    const names = held === null || held instanceof Error ? [] : held.games;
    game = chosenGame(store, names);
    picker.setOptions([{ value: "", label: names.length === 0 ? "no game" : "choose a game" }, ...names.map((g) => ({ value: g, label: g }))], game);
    drawPath();
  }

  function drawPath(): void {
    const at = held === null || held instanceof Error || game === "" ? "" : `${held.folder.replace(/\/+$/, "")}/${game}`;
    gamePath.replaceChildren(at);
    gamePath.title = at;
  }

  // draw draws p on the rows and the counts, or no plan at all.
  function draw(p: ExportPlan | null): void {
    const steps = new Map((p?.steps ?? []).map((st) => [st.id, st]));
    for (const [id, row] of rows) row.show(steps.get(id));
    const n = p === null ? null : planCounts(p);
    const counted: [string, string, number][] = n === null ? [] : [["new", "new", n.new], ["in game", "in-game", n.inGame], ["conflict", "conflict", n.conflict]];
    facts.replaceChildren(...counted.map(([term, cls, value]) => h("div", { class: value === 0 ? "fact" : `fact ${cls}` }, h("dt", {}, term), h("dd", {}, numberText(value)))));
    run.disabled = exporting || p === null || !canExport(p);
  }

  // plan asks for the dry run of the bag as it is; note is the line of an
  // export just run (cls "done"), kept while the plan
  // after it shows, unless that plan has a conflict.
  function plan(note = "", cls = ""): void {
    if (exporting) return;
    const mine = ++planning;
    // the plan shown is of the bag before: nothing runs on it.
    run.disabled = true;
    const ids = selectedIDs(store);
    if (held === null || held instanceof Error || game === "" || ids.length === 0) {
      draw(null);
      if (note !== "") say(note, cls);
      else if (missingGames()) { say(""); run.disabled = ids.length === 0; }
      else if (held instanceof Error) { say(""); opts.inspecting.failed(held.message); }
      else say(held !== null && ids.length > 0 ? CHOOSE_LINE : "", "choose");
      return;
    }
    exportPlan(exportRequestOf(game, ids, bagFolder(store), true, trimming, trimDB)).then(
      (p) => {
        if (mine !== planning) return;
        draw(p);
        if (planCounts(p).conflict > 0) say(p.steps.some(otherMode) ? MODE_LINE : CONFLICT_LINE, "conflict");
        else say(note, cls);
      },
      (e: unknown) => {
        if (mine !== planning) return;
        draw(null);
        say("");
        opts.inspecting.failed(textOf(e));
      },
    );
  }

  function exportNow(): void {
    if (missingGames()) { opts.inspecting.failed("no games folder: set one in settings"); return; }
    run.disabled = true;
    exporting = true;
    // a dry run still out is dropped: it would turn export back on.
    planning++;
    exportPlan(exportRequestOf(game, selectedIDs(store), bagFolder(store), false, trimming, trimDB)).then(
      (p) => {
        exporting = false;
        plan(doneText(p.steps.filter((st) => st.outcome === "new").length, p.game), "done");
      },
      (e: unknown) => {
        exporting = false;
        opts.inspecting.failed(textOf(e));
        plan();
      },
    );
  }

  function remove(id: string): void {
    const ids = removeFromSelection(store, id);
    rows.delete(id);
    opts.changed(ids);
    drawRows();
    // a conflict may have been with the row removed: no mark stands until
    // the dry run answers.
    draw(null);
    plan();
  }

  // enter sends the folder, and so does leaving it: once for the two.
  const sendFolder = () => {
    if (folder.value.trim() === bagFolder(store)) return;
    setBagFolder(store, folder.value);
    plan();
  };
  folder.addEventListener("change", sendFolder);
  folder.addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendFolder();
  });
  run.disabled = true;

  const zones: Selected = {
    panel,
    side,
    async show(): Promise<void> {
      const mine = ++showing;
      // a dry run still out is of the bag before, and so is the plan shown.
      planning++;
      run.disabled = true;
      folder.value = bagFolder(store);
      const ids = selectedIDs(store);
      for (const id of rows.keys()) if (!ids.includes(id)) rows.delete(id);
      drawRows();
      const [items, listed] = await Promise.all([
        Promise.all(ids.map(readItem)),
        games().catch((e: unknown) => (e instanceof Error ? e : new Error(String(e)))),
      ]);
      if (mine !== showing) return;
      held = listed;
      const still = new Set(selectedIDs(store));
      rows.clear();
      for (const item of items) {
        if (still.has(item.id)) rows.set(item.id, trayRow(item, { remove: () => remove(item.id), select: () => select(item.id), follow: opts.inspecting.follow }));
      }
      drawRows();
      drawGames();
      plan();
    },
    showBag(): void {
      const ids = selectedIDs(store);
      if (ids.length !== rows.size || ids.some((id) => !rows.has(id))) void zones.show();
    },
  };
  return zones;
}
