// title.ts: the page title each screen sets (decisions/0024): what the
// screen shows, then " · burk". a search names its words, else its tag,
// else every asset; its pack and kind never change it. route sets it
// before anything loads; an asset or pack not known then is named once read.
import type { Asset, Pack } from "./api";
import { assetOfPath } from "./asset_step";
import { queryOfURL } from "./bar";
import { keyOfPackPath } from "./pack";
import { baseName } from "./tile";

// APP is the title while a screen's name is not known yet.
export const APP = "burk";

// titled is the title of a screen named name.
export function titled(name: string): string {
  return `${name} · ${APP}`;
}

// assetTitle is an asset page's title: its file's base name.
export function assetTitle(a: Pick<Asset, "path">): string {
  return titled(baseName(a.path));
}

// searchTitle is the search screen's title for location.search.
export function searchTitle(search: string): string {
  const q = queryOfURL(search);
  const words = q.q.trim();
  if (words !== "") return titled(words);
  if (q.tag !== undefined) return titled(`tag ${q.tag}`);
  return titled("every asset");
}

// routeTitle is the title of the screen at pathname and search: an asset's
// when held is it (the grid's selected asset), a pack's when packs lists
// it, else APP until it is read.
export function routeTitle(pathname: string, search: string, packs: Pack[], held: Asset | null): string {
  const id = assetOfPath(pathname);
  if (id !== "") return held?.id === id ? assetTitle(held) : APP;
  const key = keyOfPackPath(pathname);
  if (key !== null) {
    const name = packs.find((p) => p.key === key)?.name;
    return name === undefined ? APP : titled(name);
  }
  if (pathname === "/shortlists") return titled("shortlists");
  if (pathname.startsWith("/shortlists/")) return titled(shortlistName(pathname));
  if (pathname === "/export") return titled("export");
  return searchTitle(search);
}

// shortlistName decodes a route segment without letting malformed escapes break routing.
export function shortlistName(pathname: string): string {
  const segment = pathname.slice(12);
  try { return decodeURIComponent(segment); } catch { return segment; }
}
