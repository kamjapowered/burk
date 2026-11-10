// bag.ts: the bag as the screens show it. tray.ts keeps its ids in the
// session; each change shows them on the bar's counter, the side's bag and
// the slots' marks, and says what x does now (bagVerb) on the pack page's
// keys and the asset page.
import type { Asset } from "./api";
import { bagVerb, removeFromSelection, toggleSelection, type SelectionStore } from "./tray";

// BagOptions are where the bag is shown: the pack and asset pages read when
// it changes, null while none is shown.
export interface BagOptions {
  counted: (n: number) => void; // the bar's counter
  side: { showBag(ids: string[]): void };
  grid: { markBag(): void; readonly selectedAsset: Asset | null };
  packPage: () => { showVerb(verb: string): void } | null;
  assetPage: () => { readonly element: HTMLElement; showBag(inBag: boolean): void } | null;
}

// Bag is the bag's ids and what changes them.
export interface Bag {
  has(id: string): boolean;
  show(ids: string[]): void; // the ids now in the bag, shown everywhere
  toggle(id: string): void; // puts id in, or takes it out
  togglePicked(ids: string[]): void; // puts them all in, or takes them all out (tray.ts togglePicked)
  takeOut(id: string): void;
  showVerb(a?: Asset | null): void; // on the pack page, for a (the selected asset when left out)
}

export function createBag(opts: BagOptions, store: SelectionStore): Bag {
  let held = new Set<string>();
  const bag: Bag = {
    has: (id) => held.has(id),
    show(ids: string[]): void {
      held = new Set(ids);
      opts.counted(ids.length);
      opts.side.showBag(ids);
      opts.grid.markBag();
      bag.showVerb();
      const page = opts.assetPage();
      page?.showBag(held.has(page.element.getAttribute("data-id") ?? ""));
    },
    toggle: (id) => bag.show(toggleSelection(store, id)),
    togglePicked: (_ids) => {},
    takeOut: (id) => bag.show(removeFromSelection(store, id)),
    showVerb(a = opts.grid.selectedAsset): void {
      opts.packPage()?.showVerb(bagVerb(a !== null && held.has(a.id)));
    },
  };
  return bag;
}
