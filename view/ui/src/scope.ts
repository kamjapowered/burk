// scope.ts: what the search looks in: all, every asset of the index, or this
// view: the assets under the kind, pack and tag shown, or the packs listed.
import { urlOfQuery } from "./bar";
import { typedQuery } from "./find_typing";
import { packsPath, queryOfPacks } from "./packs_query";

export type Scope = "all" | "this view";

// scopedPath is the page that shows words, typed on the page at pathname and
// search, within scope.
export function scopedPath(scope: Scope, pathname: string, search: string, words: string): string {
  if (scope === "all") return urlOfQuery({ q: words });
  if (pathname === "/packs") return packsPath({ ...queryOfPacks(search), q: words });
  return urlOfQuery(typedQuery(pathname, search, words));
}
