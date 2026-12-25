// grid_reach.ts: reaching a hit past the grid's loaded pages: seek walks to
// an id (decisions/0021), one page at a time through Reach, the grid's
// narrow side: the cursors are keysets, so the pages cannot be asked in
// parallel.

// Reaching is what the grid offers of it (grid.ts's Grid).
export interface Reaching {
  // seek fetches maxPage hits at a time, saying loadingText, until one holds
  // id, and says its index: -1 when none does, a search or selection came
  // meanwhile, or going (when given) says to stop.
  seek(id: string, going?: () => boolean): Promise<number>;
  indexOf(id: string): number; // the loaded hit holding id's index, -1 for none
}

// Reach is what of the grid reaching needs.
export interface Reach {
  indexOf(id: string): number; // the loaded hit holding id's index, -1 for none
  // more fetches the page of limit after the loaded hits, or waits for the
  // one in flight; false when the search has no more.
  more(limit: number): Promise<boolean>;
  search(): number; // counts the searches shown
  picks(): number; // counts the selections made
  seeking(on: boolean): void; // says loadingText over the view while on
}

// seekIn fetches pages of limit until one holds id and says its index: -1
// when none does, a search or selection came meanwhile, or going says stop.
export async function seekIn(r: Reach, id: string, limit: number, going: () => boolean): Promise<number> {
  const mine = r.search();
  const before = r.picks();
  try {
    for (;;) {
      const index = r.indexOf(id); // from 0: a stale cursor starts over
      if (index >= 0) return index;
      r.seeking(true);
      if (!(await r.more(limit))) return -1;
      if (mine !== r.search() || r.picks() !== before || !going()) return -1;
    }
  } finally {
    if (mine === r.search()) r.seeking(false);
  }
}
