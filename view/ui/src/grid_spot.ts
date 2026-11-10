// grid_spot.ts: a tab's spot, where its grid was left (its scroll and its
// selected asset), kept while the query stays the same: the words, the pack
// and the tag, on the search, or the pack, on a pack page. the tabs of one
// query differ in their kind alone.
import type { Asset } from "./api";

// sameQuery says whether the pages a and b (each a pathname and its
// search, as location gives them) are tabs of one query: the same screen,
// words, pack and tag, whatever their kinds.
export function sameQuery(a: string, b: string): boolean {
  void a;
  void b;
  return false;
}

// tabHolds says whether the tab of kind (undefined for all) holds a.
export function tabHolds(kind: string | undefined, a: Asset): boolean {
  void kind;
  void a;
  return false;
}
