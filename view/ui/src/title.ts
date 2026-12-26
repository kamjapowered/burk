// title.ts: the page title each screen sets (decisions/0024): what the
// screen shows, then " · burk". a search names its words, else its tag,
// else every asset; its pack and kind never change it. route sets it
// before anything loads; an asset not known then is named once read.
import { tagsOfQuery, type Asset, type Pack } from "./api";
import { assetOfPath } from "./asset_step";
import { queryOfURL } from "./bar";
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
  const tags = tagsOfQuery(q);
  if (tags.length > 0) return titled(`tag ${tags.join(" ")}`);
  return titled("every asset");
}

// routeTitle is the title of the screen at pathname and search: an asset's
// when held is it (the grid's selected asset), else APP until it is read; a
// view's name; a search's, its words else its tag.
export function routeTitle(pathname: string, search: string, packs: Pack[], held: Asset | null): string {
  const id = assetOfPath(pathname);
  if (id !== "") return held?.id === id ? assetTitle(held) : APP;
  if (["/packs", "/bag", "/export", "/shortlists", "/settings"].includes(pathname)) return titled(pathname.slice(1));
  return searchTitle(search);
}
