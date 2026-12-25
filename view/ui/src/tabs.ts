// tabs.ts: a view's tabs, the row over its inventory: .tabs[role=tablist]
// of button.tab.frame[role=tab], the one shown .tab-on.
import { h } from "./dom";

// RESULTS_ID is the id of the panel the tabs control (role=tabpanel).
export const RESULTS_ID = "results";

// Tab is one tab: what its data-<attr> says, its count, its glyph if any.
export interface Tab {
  name: string;
  count: number;
  on: boolean;
  pick: () => void;
  icon?: HTMLElement;
}

// tabList is tabs, named label, each carrying its name as attr.
export function tabList(label: string, attr: "data-kind" | "data-tab", tabs: Tab[]): HTMLElement {
  return h("div", { class: "tabs", role: "tablist", "aria-label": label }, ...tabs.map((t) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        class: t.on ? "tab frame tab-on" : "tab frame",
        [attr]: t.name,
        "aria-selected": t.on ? "true" : "false",
        "aria-controls": RESULTS_ID,
        onclick: () => t.pick(),
      },
      ...(t.icon === undefined ? [] : [t.icon]),
      h("span", { class: "tab-label" }, t.name),
      h("span", { class: "tab-count" }, t.count.toLocaleString("en-US")),
    ),
  ));
}
