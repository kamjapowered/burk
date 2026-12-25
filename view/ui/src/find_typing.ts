// find_typing.ts: find searches as it is typed into (decisions/0023): a
// short pause after the last key, then the search; enter at once. a burst
// of typing is one history entry: its first search pushes one, the later
// ones replace it, and anything else that routes ends it. what is searched
// is the grid shown, its words changed (typedQuery).
import type { SearchQuery } from "./api";
import { queryOfURL, urlOfQuery } from "./bar";
import { keyOfPackPath, kindOfPackSearch } from "./packs_query";

// PAUSE is the ms find waits after a key: longer than the gap between the
// keys of quick typing, so a burst asks one search.
export const PAUSE = 150;

// typedQuery is the search words typed on the page at pathname and search:
// the search's own, its kind, pack and tag kept; a pack page's pack and
// tab; elsewhere (an asset, the export screen) the words over everything.
export function typedQuery(pathname: string, search: string, words: string): SearchQuery {
  if (pathname === "/") return { ...queryOfURL(search), q: words };
  const pack = keyOfPackPath(pathname);
  if (pack === null) return { q: words };
  const q: SearchQuery = { q: words, pack };
  const kind = kindOfPackSearch(search);
  if (kind !== undefined) q.kind = kind;
  return q;
}

// FindTyping is what find tells as it is typed into.
export interface FindTyping {
  typed(words: string): void; // find changed: searched after the pause
  entered(words: string): void; // enter: searched at once, the pause dropped
  end(): void; // another route: the pause dropped, the burst ended
}

// FindTypingOptions are the page and how a search is shown.
export interface FindTypingOptions {
  here: () => { pathname: string; search: string }; // the page shown, as location
  show: (path: string, replace: boolean) => void; // routes to path, its entry replaced or pushed
  // path is the page that shows words typed on the page at pathname and
  // search; typedQuery's search when left out.
  path?: (pathname: string, search: string, words: string) => string;
}

// createFindTyping shows the search of the words on the page shown. typed
// words that change nothing show nothing; entered ones search again in
// place. an entered search ends the burst.
export function createFindTyping(opts: FindTypingOptions, pause = PAUSE): FindTyping {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // burst is true while the current entry is the one typing made.
  let burst = false;

  function drop(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function commit(words: string, typed: boolean): void {
    drop();
    const { pathname, search } = opts.here();
    const path = opts.path?.(pathname, search, words) ?? urlOfQuery(typedQuery(pathname, search, words));
    const same = path === pathname + search;
    if (typed && same) return;
    // show routes, which ends the burst; a typed search then begins one.
    opts.show(path, burst || same);
    burst = typed;
  }

  return {
    typed(words: string): void {
      drop();
      timer = setTimeout(() => commit(words, true), pause);
    },
    entered(words: string): void {
      commit(words, false);
    },
    end(): void {
      drop();
      burst = false;
    },
  };
}
