// tray_plan.ts: the export screen's words for a plan (docs/design.md,
// decisions/0018): the request a plan is asked with, what a row says of
// its step, the plan panel's counts and its one line, the bag's count.
import { numberText } from "./bar";
import type { ExportPlan, ExportRequest, ExportStep } from "./api";

// exportRequestOf is POST /api/export's request for ids into game, in
// their order, each with its folder in folders as its to; one with none
// leaves to out.
export function exportRequestOf(game: string, ids: string[], folders: Record<string, string>, dryRun: boolean): ExportRequest {
  const items = ids.map((id) => (folders[id] === undefined ? { id } : { id, to: folders[id] }));
  return { game, items, dry_run: dryRun };
}

// stepText is a step as burk export prints it: "new", "already there", or
// a conflict with whom the file belongs to.
export function stepText(s: ExportStep): string {
  return s.outcome === "conflict" ? `conflict, ${ownerText(s)}` : s.outcome;
}

// ownerText is what a row says beside a conflict's target: whom the file
// belongs to; "" for a step that is no conflict.
export function ownerText(s: ExportStep): string {
  if (s.outcome !== "conflict") return "";
  return s.owner === undefined || s.owner === "" ? "not exported by burk" : `owned by ${s.owner}`;
}

// PlanCounts are the plan panel's facts: how many steps of each outcome.
export interface PlanCounts {
  new: number;
  there: number; // already there
  conflict: number;
}

// planCounts counts plan's steps by outcome.
export function planCounts(plan: ExportPlan): PlanCounts {
  const n: PlanCounts = { new: 0, there: 0, conflict: 0 };
  for (const s of plan.steps) {
    if (s.outcome === "new") n.new++;
    else if (s.outcome === "already there") n.there++;
    else n.conflict++;
  }
  return n;
}

// filesText is the main panel's count of the bag: "1 file", "3 files".
export function filesText(n: number): string {
  return `${numberText(n)} ${n === 1 ? "file" : "files"}`;
}

// CONFLICT_LINE is the plan panel's one line while a conflict stops the export.
export const CONFLICT_LINE = "a conflict stops the export: give that file another folder, or remove it.";

// CHOOSE_LINE is the plan panel's one line while no game is chosen.
export const CHOOSE_LINE = "choose a game";

// doneText is the plan panel's line once an export copied n files into game.
export function doneText(n: number, game: string): string {
  return `exported ${filesText(n)} into ${game}, listed in assets/burk.json.`;
}

// canExport says whether plan may run: it plans something and has no
// conflict, since a conflict refuses the whole export.
export function canExport(plan: ExportPlan): boolean {
  return plan.steps.length > 0 && plan.steps.every((s) => s.outcome !== "conflict");
}
