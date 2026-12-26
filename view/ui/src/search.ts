// search.ts: the assets view's tabs and inventory (decisions/0033): the kind
// tabs over a framed panel holding "n found" (or "n assets" for every asset,
// decisions/0019), the browsable tag-filter strip, and the grid; or nothing
// found's line.
import { tagsOfQuery, type SearchQuery } from "./api";
import { everyAsset, headingText, nothingText, renderTabs, renderTagStrip } from "./bar";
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
  showResults(q: SearchQuery, counts: Record<string, number>, tagCounts: Record<string, number> | undefined, total: number, allCount?: number): void;
  showCounts(q: SearchQuery, counts: Record<string, number>, tagCounts: Record<string, number> | undefined, total: number, allCount?: number): void;
}

// createSearchPanel shows grid, the grid's scroller; go is a tab or tag chip's search.
export function createSearchPanel(grid: HTMLElement, go: (q: SearchQuery) => void): SearchPanel {
  const count = h("h2", { class: "count" });
  const head = h("div", { class: "panel-head" }, count);
  const tabs = tabsSlot();
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" });
  // the search the heading counts, as the grid's pages land.
  let shown: SearchQuery = { q: "" };

  function toggleTag(q: SearchQuery, tag: string): void {
    const active = tagsOfQuery(q);
    const next = active.includes(tag) ? active.filter((t) => t !== tag) : [...active, tag];
    go({ ...q, tag: undefined, tags: next.length > 0 ? next : undefined });
  }

  function drawChrome(q: SearchQuery, counts: Record<string, number>, tagCounts: Record<string, number> | undefined, total: number, allCount?: number): void {
    shown = q;
    const all = allCount ?? (q.kind === undefined ? total : undefined);
    tabs.replaceChildren(renderTabs(counts, q.kind, (kind) => go({ ...q, kind }), all));
    count.replaceChildren(headingText(q, total));
    head.replaceChildren(count, renderTagStrip(tagCounts, tagsOfQuery(q), (tag) => toggleTag(q, tag)));
  }

  return {
    tabs,
    panel,
    counted(total: number): void {
      count.replaceChildren(headingText(shown, total));
    },
    showCounts(q: SearchQuery, counts: Record<string, number>, tagCounts: Record<string, number> | undefined, total: number, allCount?: number): void {
      drawChrome(q, counts, tagCounts, total, allCount);
    },
    // showResults puts the tabs with counts over the panel, the count and
    // tag strip in the panel's head, and the grid or nothing found's line.
    showResults(q: SearchQuery, counts: Record<string, number>, tagCounts: Record<string, number> | undefined, total: number, allCount?: number): void {
      drawChrome(q, counts, tagCounts, total, allCount);
      const tags = tagsOfQuery(q);
      const nothing = everyAsset(q) ? "no assets" : nothingText(q.q.trim() || tags.join(" "));
      panel.replaceChildren(head, total === 0 ? h("p", { class: "nothing" }, nothing) : grid);
    },
  };
}
