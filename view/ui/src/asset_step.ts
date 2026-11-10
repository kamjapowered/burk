// asset_step.ts: ← and → on an asset page opened from a grid step to the
// grid's previous and next asset, in the grid's order, the url replaced so
// one back returns to the grid (decisions/0022). the step selects the asset
// in the grid, so the grid is back on the one ended on. a page loaded by
// its url, or reached from anything but a grid holding it, has no steps.
import type { Asset } from "./api";
import type { Grid } from "./grid";

// STEP_KEYS are the asset page's legend rows while it steps, first.
export const STEP_KEYS: [string, string][] = [
  ["←", "previous"],
  ["→", "next"],
];

// stepBy is how far key steps: -1, 1, or 0 for a key that is no step.
export function stepBy(key: string): number {
  return key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
}

// StepState is what the history entry of an asset page opened from a grid
// carries: the grid's page (a pathname and its search).
export interface StepState {
  grid: string;
}

// gridOfState is the grid page a history entry's state names, "" for none.
export function gridOfState(state: unknown): string {
  if (typeof state !== "object" || state === null || !("grid" in state)) return "";
  return typeof state.grid === "string" ? state.grid : "";
}

// assetOfPath is the id an asset page's location.pathname names, "" when
// it is no asset page.
export function assetOfPath(pathname: string): string {
  const m = pathname.match(/^\/a\/([^/]+)$/);
  if (m === null) return "";
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return ""; // a stray % is no id
  }
}

// StepOptions are what the stepper reads and calls out to.
export interface StepOptions {
  grid: Grid;
  gridPage: () => string; // the page the grid holds the hits of, "" for none
  show: () => void; // shows the asset page of the url, which a step replaced
  failed: (e: unknown) => void; // a page the step fetched did not come
}

// Stepper steps the asset page shown.
export interface Stepper {
  // steps says whether the page of id steps: opened from the grid holding
  // it. its keys are read from the url, so a step may follow a step at once.
  steps(id: string): boolean;
  // key steps for an arrow and says whether it was one, a step or not.
  key(key: string): boolean;
}

export function createStepper(opts: StepOptions): Stepper {
  // stepping counts the steps asked: a hit that lands for an older one, or
  // after the page changed, is dropped.
  let stepping = 0;

  function steps(id: string): boolean {
    const page = opts.gridPage();
    return page !== "" && gridOfState(history.state) === page && opts.grid.indexOf(id) >= 0;
  }

  async function step(id: string, by: number): Promise<void> {
    const mine = ++stepping;
    const index = opts.grid.indexOf(id) + by;
    if (index < 0) return;
    const next: Asset | null = await opts.grid.hitAt(index);
    const here = assetOfPath(location.pathname);
    // a stale cursor meanwhile starts the grid over from its first page,
    // which may no longer hold the asset, or hold it elsewhere: no step then.
    if (next === null || mine !== stepping || here !== id || opts.grid.indexOf(id) + by !== index || !steps(id)) return;
    opts.grid.select(index);
    history.replaceState(history.state, "", `/a/${encodeURIComponent(next.id)}`);
    opts.show();
  }

  return {
    steps,
    key(key: string): boolean {
      const by = stepBy(key);
      // the url names the page at once; its asset is still read after a step.
      const id = assetOfPath(location.pathname);
      if (by === 0 || id === "" || !steps(id)) return false;
      step(id, by).catch(opts.failed);
      return true;
    },
  };
}
