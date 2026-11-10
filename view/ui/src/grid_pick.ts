// grid_pick.ts: the grid's selection and the range picked with it
// (decisions/0025). the selected index is the slot the keys act on, the
// last one moved to; the anchor is the last plain selection; the picked
// are every loaded slot from the anchor to the selected, in the grid's
// order. a plain selection collapses the range to one.
import type { Asset } from "./api";

// PickingOptions are what the selection reads and calls out to.
export interface PickingOptions {
  hits: () => Asset[]; // the loaded hits
  marked: () => void; // draws the drawn slots' marks again, as isPicked says
  chosen?: (a: Asset | null) => void; // the selected slot's asset, each time it changes
  picked?: (assets: Asset[]) => void; // the picked, each time they change
}

// Picking is the grid's selection.
export interface Picking {
  readonly selected: number; // -1 for none
  readonly picks: number; // the selections made: select and extend
  readonly picked: Asset[];
  isPicked(index: number): boolean;
  select(index: number): void; // index alone, the anchor; out of the hits, none
  extend(index: number): void; // from the anchor to index; with none selected, select
  collapse(): boolean; // a range to its selected slot, saying whether there was one
  drop(): void; // a search shown: nothing selected, not counted as a pick
  // restarted is the hits replaced in place: the selected index is kept
  // when they still reach it, the range collapsed to it.
  restarted(): void;
}

export function createPicking(opts: PickingOptions): Picking {
  let selected = -1;
  let anchor = -1;
  let picks = 0;
  // told is the range last called out, [-1, -1] for none.
  let told: [number, number] = [-1, -1];

  const range = (): [number, number] => (selected < 0 ? [-1, -1] : [Math.min(anchor, selected), Math.max(anchor, selected)]);
  const valid = (index: number) => index >= 0 && index < opts.hits().length;

  function picked(): Asset[] {
    const [lo, hi] = range();
    return lo < 0 ? [] : opts.hits().slice(lo, hi + 1);
  }

  // settle marks the slots and calls out what changed since before (the
  // selected index then); fresh calls out both, the hits being new.
  function settle(before: number, fresh = false): void {
    opts.marked();
    if (selected !== before || fresh) opts.chosen?.(selected < 0 ? null : opts.hits()[selected]);
    const now = range();
    if (now[0] === told[0] && now[1] === told[1] && (!fresh || now[0] < 0)) return;
    told = now;
    opts.picked?.(picked());
  }

  const picking: Picking = {
    get selected() {
      return selected;
    },
    get picks() {
      return picks;
    },
    get picked() {
      return picked();
    },
    isPicked(index: number): boolean {
      const [lo, hi] = range();
      return lo >= 0 && index >= lo && index <= hi;
    },
    select(index: number): void {
      picks++;
      const before = selected;
      selected = valid(index) ? index : -1;
      anchor = selected;
      settle(before);
    },
    extend(index: number): void {
      if (selected < 0 || !valid(index)) {
        picking.select(index);
        return;
      }
      picks++;
      const before = selected;
      selected = index;
      settle(before);
    },
    collapse(): boolean {
      if (anchor === selected) return false;
      anchor = selected;
      settle(selected);
      return true;
    },
    drop(): void {
      const before = selected;
      selected = -1;
      anchor = -1;
      if (before >= 0) opts.chosen?.(null);
      if (told[0] < 0) return;
      told = [-1, -1];
      opts.picked?.([]);
    },
    restarted(): void {
      if (!valid(selected)) selected = -1;
      anchor = selected;
      settle(selected, true);
    },
  };
  return picking;
}
