// api.ts: the json shapes burk serve answers with, mirrored by hand from
// view/http/api.go (contract_test.go checks every field), and the fetches
// that ask for them.

// Asset is an asset, in a search's hits and from /api/assets/{id}. what is
// unknown is left out.
export interface Asset {
  id: string;
  kind: string;
  pack: string; // the pack's key
  pack_name?: string; // in a search's hits
  path: string;
  size: number;
  crc32?: string; // 8 hex digits
  width?: number;
  height?: number;
  duration_ms?: number;
  tags?: string[]; // from /api/assets/{id}: its own and its packs'
  // pack_tags are those of tags a pack around it holds, from
  // /api/assets/{id}: the asset's page cannot remove them.
  pack_tags?: PackTag[];
}

// PackTag is a tag an asset has from a pack around it: the word and the
// closest pack's key.
export interface PackTag {
  tag: string;
  pack: string;
}

// SearchResult is /api/search's answer: the hits of one page, how many
// assets matched in all, and the cursor that asks for the next page as
// after=; left out on the last page.
export interface SearchResult {
  total: number;
  hits: Asset[];
  next?: string;
}

// Pack is a pack, in /api/packs: its key, what pack= takes, and its name.
export interface Pack {
  key: string;
  name: string;
}

// TagEdit is PUT /api/tags's request: burk tag <id> <word>... on the asset
// with id, --remove when remove. its answer is the Asset after the edit.
export interface TagEdit {
  id: string;
  words: string[];
  remove?: boolean;
}

// PackInfo is /api/packs/<key>'s answer, and that of a pack's edits: burk
// info <pack> --json's pack, and ids: the id of the asset at each file its
// licence and candidates name, for /raw/<id>. its licence is null until
// confirmed; the candidates are there only while it is not.
export interface PackInfo {
  key: string;
  name: string;
  kind: string;
  size: number;
  assets: number;
  kinds: Record<string, number>;
  tags: string[];
  licence: Licence | null;
  candidates?: string[];
  ids: Record<string, string>;
}

// Licence is a pack's confirmed licence: the file inside the pack, or none
// true, and the label when there is one. it is also PUT
// /api/packs/<key>/licence's request.
export interface Licence {
  file?: string;
  none?: boolean;
  label?: string;
}

// PackTagEdit is PUT /api/packs/<key>/tags's request: burk tag <pack>
// <word>..., --remove when remove. its answer is the PackInfo after it.
export interface PackTagEdit {
  words: string[];
  remove?: boolean;
}

// KINDS are the index's kinds, in the order burk lists them: the kind chips.
export const KINDS = ["image", "audio", "font", "model", "archive", "other"] as const;

// ErrorBody is every error's answer, with a 4xx or 5xx status.
export interface ErrorBody {
  error: string;
}

// SearchQuery is what the search bar asks: words, and the filters set.
export interface SearchQuery {
  q: string;
  kind?: string;
  pack?: string;
  tag?: string; // only assets the owner gave this word
  limit?: number;
  after?: string; // the next of the page before
}

// StaleCursor is search's error when the index changed since the page whose
// next it asked after (a 409): the order moved, so the search starts again
// from its first page.
export class StaleCursor extends Error {}

// search asks /api/search; a non-ok answer throws the server's error, a
// StaleCursor for a 409.
export async function search(query: SearchQuery): Promise<SearchResult> {
  const params = new URLSearchParams({ q: query.q });
  if (query.kind !== undefined) params.set("kind", query.kind);
  if (query.pack !== undefined) params.set("pack", query.pack);
  if (query.tag !== undefined) params.set("tag", query.tag);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.after !== undefined) params.set("after", query.after);
  const res = await fetch(`/api/search?${params}`);
  if (res.status === 409) throw new StaleCursor(await errorOf(res));
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as SearchResult;
}

// packs asks /api/packs: every pack, by key.
export async function packs(): Promise<Pack[]> {
  const res = await fetch("/api/packs");
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as Pack[];
}

// asset asks /api/assets/<id>: the asset's facts and its tags; a non-ok
// answer throws the server's error.
export async function asset(id: string): Promise<Asset> {
  const res = await fetch(`/api/assets/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as Asset;
}

// putTags sends edit as PUT /api/tags, as json, and returns the asset after
// it; a non-ok answer throws the server's error, which names a bad word.
export async function putTags(edit: TagEdit): Promise<Asset> {
  const res = await fetch("/api/tags", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(edit),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as Asset;
}

// packInfo asks /api/packs/<key>, the key one escaped path segment: the
// pack's facts, its licence or candidates, and its tags; a non-ok answer
// throws the server's error.
export async function packInfo(key: string): Promise<PackInfo> {
  const res = await fetch(packAPI(key));
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as PackInfo;
}

// putLicence sends l as PUT /api/packs/<key>/licence, as json, and returns
// the pack after it; a non-ok answer throws the server's error, which names
// a file the pack does not hold.
export async function putLicence(key: string, l: Licence): Promise<PackInfo> {
  return putPack(`${packAPI(key)}/licence`, l);
}

// putPackTags sends edit as PUT /api/packs/<key>/tags, as json, and
// returns the pack after it; a non-ok answer throws the server's error.
export async function putPackTags(key: string, edit: PackTagEdit): Promise<PackInfo> {
  return putPack(`${packAPI(key)}/tags`, edit);
}

// packAPI is the api url of the pack with key: its key one path segment,
// escaped, so its / and any url syntax in it stay the key.
function packAPI(key: string): string {
  return `/api/packs/${encodeURIComponent(key)}`;
}

// putPack sends body to url as PUT, as json, and returns the pack answered.
async function putPack(url: string, body: Licence | PackTagEdit): Promise<PackInfo> {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as PackInfo;
}

// errorOf is a non-ok answer's message: the server's ErrorBody, or else its
// status.
async function errorOf(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as ErrorBody;
    if (typeof body.error === "string" && body.error !== "") return body.error;
  } catch {
    // not json: say the status
  }
  return `${res.status} ${res.statusText}`;
}
