// search.ts: the search screen's main column (decisions/0013, docs/design.md):
// the kind tabs over a framed panel holding "n found", or "n assets" for
// every asset (decisions/0019), the tag mark and the grid; or nothing
// found's line.
import type { SearchQuery } from "./api";
import { everyAsset, headingText, nothingText, renderTabs, renderTagMark, RESULTS_ID } from "./bar";
import { h } from "./dom";

// SearchPanelOptions are what the panel calls out to.
export interface SearchPanelOptions {
  grid: HTMLElement; // the grid's scroller
  go: (q: SearchQuery) => void; // a tab or the mark changes the search
  keys: (results: boolean) => void; // the side's keys: whether results show
}

// SearchPanel is the main column's parts and what the screen tells them.
export interface SearchPanel {
  readonly tabs: HTMLElement; // the tabs' place
  readonly panel: HTMLElement; // .panel.frame
  counted(total: number): void; // the heading, as the grid's pages land
  showMark(q: SearchQuery): void; // the tag mark of q, removable
  showResults(q: SearchQuery, counts: Record<string, number>, total: number): void;
}

export function createSearchPanel(opts: SearchPanelOptions): SearchPanel {
  const count = h("h2", { class: "count" });
  const mark = h("span", { class: "mark-slot" });
  const tabs = h("div", { class: "tabs-slot" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" });
  // the search the heading counts, as the grid's pages land.
  let shown: SearchQuery = { q: "" };
  return {
    tabs,
    panel,
    counted(total: number): void {
      count.replaceChildren(headingText(shown, total));
    },
    showMark(q: SearchQuery): void {
      mark.replaceChildren(renderTagMark(q.tag, () => opts.go({ ...q, tag: undefined })));
    },
    // showResults puts the tabs with counts over the panel, and in it the
    // grid, or nothing found's line when total is 0.
    showResults(q: SearchQuery, counts: Record<string, number>, total: number): void {
      shown = q;
      tabs.replaceChildren(renderTabs(counts, q.kind, (kind) => opts.go({ ...q, kind })));
      count.replaceChildren(headingText(q, total));
      const nothing = everyAsset(q) ? "no assets" : nothingText(q.q.trim() || (q.tag ?? ""));
      const body = total === 0 ? h("p", { class: "nothing" }, nothing) : opts.grid;
      panel.replaceChildren(h("div", { class: "panel-head" }, count, mark), body);
      opts.keys(total > 0);
    },
  };
}
