// bag_review.ts: the bag's to review tab (decisions/0033 §8): a group per
// open shortlist, its name, its note and a slot per item, the rejected ones
// dimmed; and the assets sidebar (side.ts) of the slot chosen, its actions
// pick and reject.
import { decideShortlist, loadShortlist, type Asset, type PackInfo, type ShortlistDetail, type ShortlistItem, type ShortlistSummary } from "./api";
import { icon, plainClick } from "./components";
import { h } from "./dom";
import type { InspectorOptions } from "./inspector";
import { createSide } from "./side";
import { RESULTS_ID } from "./tabs";
import { baseName, markTile, renderTile } from "./tile";
import { addToSelection, type SelectionStore } from "./tray";

// ReviewOptions are what the tab reads and calls out to.
export interface ReviewOptions {
  store: SelectionStore; // sessionStorage: the selection pick adds to
  changed: (ids: string[]) => void; // the selection after it
  inspecting: InspectorOptions;
  packInfo: (key: string) => Promise<PackInfo>;
}

// Review is the tab's zones and what the view tells it.
export interface Review {
  readonly panel: HTMLElement;
  readonly side: HTMLElement;
  show(lists: Promise<ShortlistSummary[]>): Promise<void>; // the open shortlists, read again
  showBag(): void;
  leave(): void; // the sidebar's sound stops; the slot chosen and the scroll stay
}

// Slot is one item of the shortlist named list, and its tile.
interface Slot {
  list: string;
  item: ShortlistItem;
  asset: Asset;
  tile: HTMLElement;
}

export function createReview(opts: ReviewOptions): Review {
  const message = h("p", { class: "message" });
  const groups = h("div", { class: "review-groups" });
  const panel = h("div", { class: "panel frame", id: RESULTS_ID, role: "tabpanel" }, message, groups);
  let slots: Slot[] = [];
  let chosen: { list: string; id: string } | null = null;
  let scrolled = 0;
  let here = false;
  // showing counts the shows: lists read for an older one are dropped.
  let showing = 0;
  // deciding is the last decision sent: each waits for the one before, so
  // answers land in the order they were asked.
  let deciding: Promise<void> = Promise.resolve();

  const fail = (e: unknown) => message.replaceChildren(e instanceof Error ? e.message : String(e));
  const decide = (id: string, which: "pick" | "reject") => {
    // the sidebar may still show the slot chosen before.
    if (chosen === null || chosen.id !== id) return;
    const { list } = chosen;
    deciding = deciding.then(() => send(list, id, which)).catch(fail);
  };
  const side = createSide({ ...opts.inspecting, decide }, opts.packInfo);

  async function send(list: string, id: string, which: "pick" | "reject"): Promise<void> {
    const now = await decideShortlist(list, { pick: [], reject: [], reset: [], [which]: [id] });
    message.replaceChildren();
    if (which === "pick") opts.changed(addToSelection(opts.store, id));
    for (const s of slots) {
      if (s.list === list) s.item = now.items.find((i) => i.id === s.item.id) ?? s.item;
    }
    mark();
  }

  function mark(): void {
    for (const s of slots) {
      markTile(s.tile, s.list === chosen?.list && s.item.id === chosen.id, opts.inspecting.inBag(s.item.id));
      s.tile.classList.toggle("rejected", s.item.status === "rejected");
    }
  }

  function choose(s: Slot | undefined): void {
    chosen = s === undefined ? null : { list: s.list, id: s.item.id };
    mark();
    side.choose(s?.asset ?? null);
  }

  // slotOf is item's tile; one gone from the index has nothing to choose.
  function slotOf(list: string, item: ShortlistItem, index: number): HTMLElement {
    if (item.asset === undefined) {
      return h("div", { class: "tile missing", title: `${item.locator} is gone from the index` },
        h("div", { class: "face frame" }, icon("other"), h("span", { class: "face-text" }, "missing")),
        h("div", { class: "name" }, baseName(item.locator)));
    }
    const { asset } = item;
    const tile = renderTile(asset, index, false, opts.inspecting.thumbs);
    tile.removeAttribute("tabindex");
    const slot: Slot = { list, item, asset, tile };
    slots.push(slot);
    tile.addEventListener("click", (e) => {
      if (!plainClick(e)) return;
      e.preventDefault();
      if (!tile.classList.contains("selected")) choose(slot);
    });
    tile.addEventListener("dblclick", () => opts.inspecting.expand(asset));
    return tile;
  }

  function draw(lists: ShortlistDetail[]): void {
    slots = [];
    groups.replaceChildren(...lists.map((l) =>
      h("section", { class: "review-group", "data-shortlist": l.name },
        h("h2", {}, l.name),
        ...(l.note === undefined || l.note === "" ? [] : [h("p", { class: "note" }, l.note)]),
        h("div", { class: "review-slots" }, ...l.items.map((item, i) => slotOf(l.name, item, i))))));
    if (lists.length === 0) groups.append(h("p", { class: "nothing" }, "nothing to review"));
    groups.scrollTop = scrolled;
    choose(slots.find((s) => s.list === chosen?.list && s.item.id === chosen.id));
  }

  return {
    panel,
    side: side.element,
    async show(lists: Promise<ShortlistSummary[]>): Promise<void> {
      const mine = ++showing;
      here = true;
      side.forgetPacks();
      try {
        // a decision still out would be missing from what is read.
        await deciding;
        const read = await Promise.all((await lists).map((s) => loadShortlist(s.name)));
        if (mine !== showing) return;
        message.replaceChildren();
        draw(read);
      } catch (e) {
        if (mine === showing) fail(e);
      }
    },
    showBag: mark,
    leave(): void {
      if (!here) return;
      here = false;
      showing++;
      scrolled = groups.scrollTop;
      side.choose(null);
    },
  };
}
