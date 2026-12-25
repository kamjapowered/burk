// asset_step.ts: what the url and history entry of an expanded asset say:
// its id, and the grid it was expanded from.

// stepBy is how far key steps: -1, 1, or 0 for a key that is no step.
export function stepBy(key: string): number {
  return key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
}

// StepState is what the history entry of an asset expanded from a grid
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
