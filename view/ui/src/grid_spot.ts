// grid_spot.ts: a tab's spot, where its grid was left (its scroll and its
// selected asset), kept while the query stays the same: the words, the pack
// and the tag, on the search, or the pack, on a pack page. the tabs of one
// query differ in their kind alone. a tab switch carries the selected asset
// to the new tab when that tab holds it (decisions/0021).
import type { Asset } from "./api";
import { viewOfGrid, type Grid } from "./grid";

// queryOf is what of page (a pathname and its search) names its query,
// the kind left out; null for a page with no grid.
function queryOf(page: string): string | null {
  const at = page.indexOf("?");
  const path = at < 0 ? page : page.slice(0, at);
  if (path !== "/" && !/^\/p\/[^/]+$/.test(path)) return null;
  const params = new URLSearchParams(at < 0 ? "" : page.slice(at));
  return JSON.stringify([path, ...["q", "pack", "tag"].map((k) => params.get(k) ?? "")]);
}

// sameQuery says whether the pages a and b (each a pathname and its
// search, as location gives them) are tabs of one query: the same screen,
// words, pack and tag, whatever their kinds.
export function sameQuery(a: string, b: string): boolean {
  const qa = queryOf(a);
  return qa !== null && qa === queryOf(b);
}

// tabHolds says whether the tab of kind (undefined for all) holds a.
export function tabHolds(kind: string | undefined, a: Asset): boolean {
  return kind === undefined || kind === "" || a.kind === kind;
}

// Spot is where a tab's grid was left: its scroll and its selected asset's
// id, "" for none.
interface Spot {
  scroll: number;
  id: string;
}

// Spots are the spots of the current query's tabs.
export interface Spots {
  // leave notes the spot of page, the one the grid holds, while the grid is
  // in the document, and the selected asset a switch may carry; called
  // before the page to shows. while a place is unsettled and nothing was
  // selected since it began, a switch to another tab keeps the spot as it
  // was and the carry; a page with no grid ends the place, and notes.
  leave(page: string, to: string): void;
  // place scrolls the grid, just shown with to's first page, and selects in
  // it, coming from the page from: the selection carried when to's kind
  // holds it, from to's kept spot as little scrolled as shows it; else to's
  // kept spot; else the top. a new query forgets the old one's spots. a hit
  // past the loaded pages is fetched to, saying so; a selection made
  // meanwhile wins. current says to is still the page shown.
  place(from: string, to: string, kind: string | undefined, current: () => boolean): Promise<void>;
  // back shows page's grid as it was left, the grid holding it still: its
  // scroll, and the focus on its selected slot so the arrows go on from it;
  // a selection moved since (asset_step.ts) is scrolled to as little as shows it.
  back(page: string): Promise<void>;
}

export function createSpots(grid: Grid): Spots {
  const spots = new Map<string, Spot>();
  let carried: Asset | null = null;
  // placing counts the places begun; settled is false while the latest
  // runs, picked the grid's picks when it began.
  let placing = 0;
  let settled = true;
  let picked = 0;

  function scroll(top: number): void {
    grid.element.scrollTop = top;
  }

  return {
    leave(page: string, to: string): void {
      if (!settled && queryOf(to) === null) {
        placing++;
        settled = true;
      }
      if (!settled && grid.picks === picked) return;
      carried = grid.selectedAsset;
      if (page === "" || !grid.element.isConnected) return;
      spots.set(page, { scroll: grid.element.scrollTop, id: carried?.id ?? "" });
    },
    async place(from: string, to: string, kind: string | undefined, current: () => boolean): Promise<void> {
      if (!sameQuery(from, to)) {
        spots.clear();
        carried = null;
      }
      const kept = spots.get(to) ?? { scroll: 0, id: "" };
      const carry = carried !== null && tabHolds(kind, carried) ? carried.id : "";
      const mine = ++placing;
      settled = false;
      picked = grid.picks;
      try {
        // grid.show made the rows as tall as the search, so they take it.
        scroll(kept.scroll);
        void grid.update(viewOfGrid(grid.element)).catch(() => undefined);
        // the place ends with another route, or a selection made meanwhile.
        const going = () => mine === placing && current() && grid.picks === picked;
        for (const id of [carry, kept.id]) {
          if (id === "") continue;
          const index = await grid.seek(id, going);
          if (!going()) break;
          if (index < 0) continue;
          await grid.update(viewOfGrid(grid.element));
          if (!going()) break;
          // the carried slot is scrolled to; the kept one is where it was left.
          if (id === carry) grid.selectID(id);
          else grid.select(index);
          break;
        }
      } finally {
        if (mine === placing) settled = true;
      }
      if (mine === placing && current()) await grid.update(viewOfGrid(grid.element));
    },
    back(page: string): Promise<void> {
      const spot = spots.get(page) ?? { scroll: 0, id: "" };
      scroll(spot.scroll);
      const drawn = grid.update(viewOfGrid(grid.element));
      // ← and → on the asset page moved the selection: it is scrolled to,
      // and the spot is where it ended.
      const now = grid.selectedAsset;
      if (now !== null && now.id !== spot.id) {
        grid.selectID(now.id);
        spots.set(page, { scroll: grid.element.scrollTop, id: now.id });
      }
      grid.element.querySelector<HTMLElement>(".tile.selected")?.focus({ preventScroll: true });
      return drawn;
    },
  };
}
