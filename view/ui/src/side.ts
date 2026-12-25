// side.ts: the sidebar beside the assets grid: the selected slot's
// inspector (inspector.ts), empty with none; and the frame every view's
// sidebar is drawn in.
import type { Asset, PackInfo } from "./api";
import { readAsset } from "./detail";
import { h } from "./dom";
import { createInspector, type Inspector, type InspectorOptions } from "./inspector";

// sidebar is an empty aside.side.frame, at the one place every view has it.
export function sidebar(): HTMLElement {
  return h("aside", { class: "side frame", "data-zone": "sidebar" });
}

// Side is the sidebar and what the grid tells it.
export interface Side {
  readonly element: HTMLElement;
  // the selected slot's asset, or none; decide is a shortlist item's pick and reject.
  choose(a: Asset | null, decide?: InspectorOptions["decide"]): void;
  showBag(): void; // the bag changed
  packOf(key: string): Promise<PackInfo | null>; // the pack's, asked once until forgotten; null when it failed
  forgetPacks(): void; // the packs' names and licences are asked again
}

export function createSide(opts: InspectorOptions, packInfo: (key: string) => Promise<PackInfo>): Side {
  const element = sidebar();
  const packsRead = new Map<string, Promise<PackInfo | null>>();
  let shown: Inspector | null = null;
  // choosing counts the choices: an asset read for an older one is dropped.
  let choosing = 0;

  function show(next: Inspector | null): void {
    shown?.leave();
    shown = next;
    element.replaceChildren(...(next === null ? [] : [next.element]));
  }

  const side: Side = {
    element,
    choose(a: Asset | null, decide?: InspectorOptions["decide"]): void {
      const mine = ++choosing;
      if (a === null) return show(null);
      const draw = (full: Asset, p: PackInfo | null) => {
        if (mine === choosing) show(createInspector(full, p, { ...opts, decide }, false));
      };
      // a hit carries no tags: the asset is read whole. one gone from the
      // index meanwhile is shown as the grid holds it.
      readAsset(a.id, a, side.packOf).then(([full, p]) => draw(full, p), () => draw(a, null));
    },
    showBag: () => shown?.showBag(),
    packOf(key: string): Promise<PackInfo | null> {
      let read = packsRead.get(key);
      if (read === undefined) {
        read = packInfo(key).then(
          (p) => p,
          () => {
            packsRead.delete(key);
            return null;
          },
        );
        packsRead.set(key, read);
      }
      return read;
    },
    forgetPacks: () => packsRead.clear(),
  };
  return side;
}
