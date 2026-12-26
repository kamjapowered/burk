// tray_plan.ts: the selected tab's words for a plan (docs/design.md,
// decisions/0018): the request a plan is asked with, what a row says of
// its step, the plan's counts and its one line.
import { numberText } from "./bar";
import type { ExportPlan, ExportRequest, ExportStep } from "./api";

// exportRequestOf is POST /api/export's request for ids into game, in
// their order, each with folder as its to; "" leaves to out. trim cuts the
// audio's silence.
export function exportRequestOf(game: string, ids: string[], folder: string, dryRun: boolean, trim: boolean, db?: number): ExportRequest {
  return { game, items: ids.map((id) => (folder === "" ? { id } : { id, to: folder })), dry_run: dryRun, trim, ...(trim && db !== undefined ? { trim_db: db } : {}) };
}

// outcomeText is a step's mark: new, in game or conflict.
export function outcomeText(s: ExportStep): string {
  return s.outcome === "already there" ? "in game" : s.outcome;
}

// otherMode says whether s conflicts with its own export in the other trim
// mode: the manifest gives the file to the very asset.
export function otherMode(s: ExportStep): boolean {
  return s.outcome === "conflict" && s.owner === `${s.pack}!/${s.path}`;
}

// ownerText is what a row says beside a conflict's target: whom the file
// belongs to; "" for a step that is no conflict.
export function ownerText(s: ExportStep): string {
  if (s.outcome !== "conflict") return "";
  if (otherMode(s)) return "different trim mode";
  return s.owner === undefined || s.owner === "" ? "not exported by burk" : `owned by ${s.owner}`;
}

// PlanCounts are how many steps of a plan have each outcome.
export interface PlanCounts {
  new: number;
  inGame: number;
  conflict: number;
}

// planCounts counts plan's steps by outcome.
export function planCounts(plan: ExportPlan): PlanCounts {
  const n: PlanCounts = { new: 0, inGame: 0, conflict: 0 };
  for (const s of plan.steps) {
    if (s.outcome === "new") n.new++;
    else if (s.outcome === "already there") n.inGame++;
    else n.conflict++;
  }
  return n;
}

// CONFLICT_LINE is the sidebar's line while a conflict stops the export.
export const CONFLICT_LINE = "a conflict stops the export: change the folder, or remove that file.";

// MODE_LINE is the line while a file in the game was exported in the other
// trim mode: no folder moves it.
export const MODE_LINE = "a conflict stops the export: switch strip silence back, or delete that file from the game.";

// CHOOSE_LINE is the sidebar's line while no game is chosen.
export const CHOOSE_LINE = "choose a game";

// doneText is the sidebar's line once an export copied n files into game.
export function doneText(n: number, game: string): string {
  return `exported ${numberText(n)} ${n === 1 ? "file" : "files"} into ${game}, listed in assets/burk.json.`;
}

// canExport says whether plan may run: it plans something and has no
// conflict, since a conflict refuses the whole export.
export function canExport(plan: ExportPlan): boolean {
  return plan.steps.length > 0 && plan.steps.every((s) => s.outcome !== "conflict");
}
