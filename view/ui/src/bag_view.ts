// bag_view.ts: the bag view (decisions/0033 §8): its two tabs, selected
// (bag_selected.ts) and to review (bag_review.ts), and which is shown. a
// tab's count is the bag's size, or every item of every open shortlist.
import { fetchShortlists } from "./api";
import { createReview, type ReviewOptions } from "./bag_review";
import { createSelected } from "./bag_selected";
import { icon } from "./components";
import { tabsSlot } from "./search";
import { tabList } from "./tabs";
import { selectedIDs, type SelectionStore } from "./tray";

// BagTab is a tab of the bag view, its name as it says it.
export type BagTab = "selected" | "to review";

// bagTabOf is the tab the page at pathname shows, null when it is not the bag's.
export function bagTabOf(pathname: string): BagTab | null {
  if (pathname === "/shortlists") return "to review";
  return pathname === "/bag" || pathname === "/export" ? "selected" : null;
}

// BagZones is what a tab puts in the inventory and the sidebar.
export interface BagZones {
  readonly panel: HTMLElement;
  readonly side: HTMLElement;
}

// BagView is the view: its tabs, and the zones of the one shown.
export interface BagView {
  readonly tabs: HTMLElement;
  show(tab: BagTab): BagZones;
  showBag(): void; // the bag changed
  leave(): void; // another view is shown
}

// BagViewOptions are what the view reads and calls out to.
export interface BagViewOptions extends Omit<ReviewOptions, "store"> {
  store: SelectionStore; // sessionStorage: the selection, folder and game
}

export function createBagView(opts: BagViewOptions): BagView {
  const tabs = tabsSlot();
  const selected = createSelected(opts);
  const review = createReview(opts);
  let shown: BagTab = "selected";
  let here = false;
  let toReview = 0;
  // counting counts the asks: an answer for an older one is dropped.
  let counting = 0;

  function drawTabs(): void {
    const { follow } = opts.inspecting;
    tabs.replaceChildren(tabList("bag", "data-tab", [
      { name: "selected", count: selectedIDs(opts.store).length, on: shown === "selected", pick: () => follow("/bag"), icon: icon("all") },
      { name: "to review", count: toReview, on: shown === "to review", pick: () => follow("/shortlists"), icon: icon("other") },
    ]));
  }

  return {
    tabs,
    show(tab: BagTab): BagZones {
      shown = tab;
      here = true;
      drawTabs();
      const mine = ++counting;
      const lists = fetchShortlists();
      lists.then((all) => {
        if (mine !== counting) return;
        toReview = all.reduce((n, s) => n + s.picked + s.rejected + s.pending, 0);
        drawTabs();
      }, () => undefined);
      if (tab === "selected") {
        // to review says why the shortlists failed; here only their count is missing.
        void selected.show();
        return selected;
      }
      void review.show(lists);
      return review;
    },
    showBag(): void {
      drawTabs();
      // a pick sent from to review may answer once selected is shown.
      if (here && shown === "selected") selected.showBag();
      review.showBag();
    },
    leave(): void {
      here = false;
      review.leave();
    },
  };
}
