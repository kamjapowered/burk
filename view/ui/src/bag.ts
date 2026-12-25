// bag.ts: the bag as the screens show it. tray.ts keeps its ids in the
// session; each change is told to shown, which draws them again.
import { toggleSelection, type SelectionStore } from "./tray";

// Bag is the bag's ids and what changes them.
export interface Bag {
  has(id: string): boolean;
  show(ids: string[]): void; // the ids now in the bag
  toggle(id: string): void; // puts id in, or takes it out
}

export function createBag(shown: (count: number) => void, store: SelectionStore): Bag {
  let held = new Set<string>();
  const bag: Bag = {
    has: (id) => held.has(id),
    show(ids: string[]): void {
      held = new Set(ids);
      shown(ids.length);
    },
    toggle: (id) => bag.show(toggleSelection(store, id)),
  };
  return bag;
}
