// grid_pick.ts: the grid's selection: one slot, whose asset the sidebar shows.
import type { Asset } from "./api";

// PickingOptions are what the selection reads and calls out to.
export interface PickingOptions {
  hits: () => Asset[]; // the loaded hits
  marked: () => void; // draws the drawn slots' marks again
  chosen?: (a: Asset | null) => void; // the selected slot's asset, each time it changes
}

// Picking is the grid's selection.
export interface Picking {
  readonly selected: number; // -1 for none
  readonly picks: number; // the selections made with select
  select(index: number): void; // index; out of the hits, none
  drop(): void; // a search shown: nothing selected, not counted as a pick
  // restarted is the hits replaced in place: the selected index is kept
  // when they still reach it.
  restarted(): void;
}

export function createPicking(opts: PickingOptions): Picking {
  let selected = -1;
  let picks = 0;

  const valid = (index: number) => index >= 0 && index < opts.hits().length;
  const tell = () => opts.chosen?.(selected < 0 ? null : opts.hits()[selected]);

  return {
    get selected() {
      return selected;
    },
    get picks() {
      return picks;
    },
    select(index: number): void {
      picks++;
      const before = selected;
      selected = valid(index) ? index : -1;
      opts.marked();
      if (selected !== before) tell();
    },
    drop(): void {
      const before = selected;
      selected = -1;
      if (before >= 0) tell();
    },
    restarted(): void {
      if (!valid(selected)) selected = -1;
      opts.marked();
      tell();
    },
  };
}
