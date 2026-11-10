// search.ts: the search screen's main column (decisions/0013, design/ui.md):
// the kind tabs over a framed panel holding "n found", the tag mark and the
// grid; nothing found's line; or, with no search, the start screen.
import type { Pack, SearchQuery } from "./api";
import { foundText, nothingText, renderTabs, renderTagMark, RESULTS_ID, startText } from "./bar";
import { keyRow } from "./components";
import { h } from "./dom";

// SearchPanelOptions are what the panel calls out to.
export interface SearchPanelOptions {
  grid: HTMLElement; // the grid's scroller
  go: (q: SearchQuery) => void; // a tab or the mark changes the search
  keys: (results: boolean) => void; // the side's keys: whether results show
}

// SearchPanel is the main column's parts and what the screen tells them.
export interface SearchPanel {
  readonly tabs: HTMLElement; // the tabs' place, empty on the start screen
  readonly panel: HTMLElement; // .panel.frame
  counted(total: number): void; // the heading, as the grid's pages land
  showMark(q: SearchQuery): void; // the tag mark of q, removable
  showResults(q: SearchQuery, counts: Record<string, number>, total: number): void;
  showStart(packs: Promise<Pack[]>): void;
}

export function createSearchPanel(opts: SearchPanelOptions): SearchPanel {
  const count = h("h2", { class: "count" });
  const mark = h("span", { class: "mark-slot" });
  const tabs = h("div", { class: "tabs-slot" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID });
  return {
    tabs,
    panel,
    counted(total: number): void {
      count.replaceChildren(foundText(total));
    },
    showMark(q: SearchQuery): void {
      mark.replaceChildren(renderTagMark(q.tag, () => opts.go({ ...q, tag: undefined })));
    },
    // showResults puts the tabs with counts over the panel, and in it the
    // grid, or nothing found's line when total is 0.
    showResults(q: SearchQuery, counts: Record<string, number>, total: number): void {
      tabs.replaceChildren(renderTabs(counts, q.kind, (kind) => opts.go({ ...q, kind })));
      count.replaceChildren(foundText(total));
      const body = total === 0 ? h("p", { class: "nothing" }, nothingText(q.q.trim() || (q.tag ?? ""))) : opts.grid;
      panel.setAttribute("role", "tabpanel");
      panel.replaceChildren(h("div", { class: "panel-head" }, count, mark), body);
      opts.keys(total > 0);
    },
    // showStart is the start screen: what there is to search, and the / key.
    showStart(packs: Promise<Pack[]>): void {
      tabs.replaceChildren();
      // with no tabs, the panel is no tab's.
      panel.removeAttribute("role");
      const line = h("p", { class: "start-title" });
      packs.then((all) => line.replaceChildren(startText(all.reduce((n, p) => n + p.assets, 0), all.length)), () => undefined);
      panel.replaceChildren(h("div", { class: "start" }, line, h("p", { class: "start-how" }, "by name, pack or tag"), keyRow("/", "find")));
      opts.keys(false);
    },
  };
}
