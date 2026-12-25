// packs_query.ts: which packs the packs view lists, held in its url
// (/packs?tab=&q=), and the pages a pack's key names.
import type { PackRow } from "./api";

// PACK_TABS are the packs view's tabs, in order.
export const PACK_TABS = ["all", "unconfirmed", "unreadable"] as const;
export type PackTab = (typeof PACK_TABS)[number];

// PacksQuery is the tab shown and the words a pack's name must hold.
export interface PacksQuery {
  tab: PackTab;
  q: string;
}

export function queryOfPacks(search: string): PacksQuery {
  const params = new URLSearchParams(search);
  return { tab: PACK_TABS.find((t) => t === params.get("tab")) ?? "all", q: params.get("q") ?? "" };
}

export function packsPath(q: PacksQuery): string {
  const params = new URLSearchParams();
  if (q.tab !== "all") params.set("tab", q.tab);
  if (q.q !== "") params.set("q", q.q);
  const query = params.toString();
  return query === "" ? "/packs" : `/packs?${query}`;
}

// inTab says whether tab lists p. a pack that cannot be read has no licence
// to confirm: it is unreadable, not unconfirmed.
export function inTab(p: PackRow, tab: PackTab): boolean {
  if (tab === "all") return true;
  return tab === "unreadable" ? p.error !== undefined : p.error === undefined && p.licence === null;
}

// named are the packs whose name holds every one of words, in any case.
export function named(packs: PackRow[], words: string): PackRow[] {
  const all = words.toLowerCase().split(/\s+/).filter((w) => w !== "");
  return packs.filter((p) => all.every((w) => p.name.toLowerCase().includes(w)));
}

// keyOfPackPath is the key /p/<key>, a link to a pack from before the packs
// view, names; null for any other pathname.
export function keyOfPackPath(pathname: string): string | null {
  const m = pathname.match(/^\/p\/([^/]+)$/);
  if (m === null) return null;
  try {
    return decodeURIComponent(m[1]!);
  } catch {
    return null; // a stray % is no key
  }
}

// kindOfPackSearch is the kind such a link's search names, undefined for all.
export function kindOfPackSearch(search: string): string | undefined {
  const kind = new URLSearchParams(search).get("kind") ?? "";
  return kind === "" ? undefined : kind;
}
