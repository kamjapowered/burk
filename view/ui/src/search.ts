// search.ts: the assets view's tabs and inventory (decisions/0033): the kind
// tabs over a framed panel holding "n found", or "n assets" for every asset
// (decisions/0019), and the grid; or nothing found's line.
import type { SearchQuery } from "./api";
import { everyAsset, headingText, nothingText, renderTabs } from "./bar";
import { h } from "./dom";
import { RESULTS_ID } from "./tabs";

// tabsSlot is the tabs' place over the inventory.
export function tabsSlot(...children: Node[]): HTMLElement {
  return h("div", { class: "tabs-slot", "data-zone": "tabs" }, ...children);
}

// SearchPanel is the view's parts and what the screen tells them.
export interface SearchPanel {
  readonly tabs: HTMLElement; // the tabs' place
  readonly panel: HTMLElement; // .panel.frame
  counted(total: number): void; // the heading, as the grid's pages land
  showResults(q: SearchQuery, counts: Record<string, number>, total: number): void;
}

// createSearchPanel shows grid, the grid's scroller; go is a tab's search.
export function createSearchPanel(grid: HTMLElement, go: (q: SearchQuery) => void): SearchPanel {
  const count = h("h2", { class: "count" });
  const tabs = tabsSlot();
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" });
  // the search the heading counts, as the grid's pages land.
  let shown: SearchQuery = { q: "" };
  return {
    tabs,
    panel,
    counted(total: number): void {
      count.replaceChildren(headingText(shown, total));
    },
    // showResults puts the tabs with counts over the panel, and in it the
    // grid, or nothing found's line when total is 0.
    showResults(q: SearchQuery, counts: Record<string, number>, total: number): void {
      shown = q;
      tabs.replaceChildren(renderTabs(counts, q.kind, (kind) => go({ ...q, kind })));
      count.replaceChildren(headingText(q, total));
      const nothing = everyAsset(q) ? "no assets" : nothingText(q.q.trim() || (q.tag ?? ""));
      panel.replaceChildren(count, total === 0 ? h("p", { class: "nothing" }, nothing) : grid);
    },
  };
}
