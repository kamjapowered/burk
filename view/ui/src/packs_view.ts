// packs_view.ts: the packs view (/packs, decisions/0033 §7): the tabs all,
// unconfirmed and unreadable, a row per pack (pack_row.ts) and the selected
// one's sidebar (pack_side.ts).
import type { PackInfo, PackRow } from "./api";
import { h } from "./dom";
import { packOpenPath, renderPackRow } from "./pack_row";
import { renderPackSide } from "./pack_side";
import { inTab, named, PACK_TABS, packsPath, type PacksQuery } from "./packs_query";
import { sidebar } from "./side";
import { RESULTS_ID, tabList } from "./tabs";

// PacksViewOptions are what the view calls out to.
export interface PacksViewOptions {
  follow: (path: string) => void;
  packInfo: (key: string) => Promise<PackInfo>;
}

// PacksView is the view's three zones; show lists packs as q says.
export interface PacksView {
  readonly tabs: HTMLElement;
  readonly panel: HTMLElement;
  readonly side: HTMLElement;
  show(packs: PackRow[], q: PacksQuery): void;
}

export function createPacksView(opts: PacksViewOptions): PacksView {
  const tabs = h("div", { class: "tabs-slot", "data-zone": "tabs" });
  const list = h("div", { class: "pack-list" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, list);
  const side = sidebar();
  let packs: PackRow[] = [];
  let query: PacksQuery = { tab: "all", q: "" };
  let selected = "";
  // selecting counts the selections: a pack read for an older one is dropped.
  let selecting = 0;

  const open = (p: PackRow) => {
    if (p.error === undefined) opts.follow(packOpenPath(p.key));
  };

  function draw(): void {
    const found = named(packs, query.q);
    tabs.replaceChildren(tabList("packs", "data-tab", PACK_TABS.map((tab) => ({
      name: tab,
      count: found.filter((p) => inTab(p, tab)).length,
      on: tab === query.tab,
      pick: () => opts.follow(packsPath({ ...query, tab })),
    }))));
    const rows = found.filter((p) => inTab(p, query.tab)).map((p) => renderPackRow(p, p.key === selected, { select: () => select(p), open: () => open(p) }));
    const at = list.scrollTop;
    list.replaceChildren(...(rows.length > 0 ? rows : [h("p", { class: "nothing" }, "no packs")]));
    list.scrollTop = at;
  }

  // select marks p's row in place: a row drawn anew between a double
  // click's presses would lose it.
  function select(p: PackRow): void {
    if (selected === p.key && side.firstChild !== null) return;
    selected = p.key;
    for (const row of list.querySelectorAll(".pack-row")) row.classList.toggle("selected", row.getAttribute("data-key") === p.key);
    const mine = ++selecting;
    const show = (info: PackInfo | null, failure: string) => {
      if (mine !== selecting) return;
      side.replaceChildren(renderPackSide(p, info, failure, {
        follow: opts.follow,
        open: () => open(p),
        confirmed: (licence) => {
          packs = packs.map((q) => (q.key === p.key ? { ...q, licence } : q));
          draw();
        },
      }));
    };
    show(null, "");
    opts.packInfo(p.key).then((info) => show(info, ""), (e: unknown) => show(null, e instanceof Error ? e.message : String(e)));
  }

  return {
    tabs,
    panel,
    side,
    show(now: PackRow[], q: PacksQuery): void {
      packs = now;
      query = q;
      if (selected !== "" && !packs.some((p) => p.key === selected)) {
        selected = "";
        selecting++;
        side.replaceChildren();
      }
      draw();
    },
  };
}
