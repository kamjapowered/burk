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
  derived_tags?: string[]; // from /api/assets/{id}: derived from kind, metadata, path and pack
}

// PackTag is a tag an asset has from a pack around it: the word and the
// closest pack's key.
export interface PackTag {
  tag: string;
  pack: string;
}

// SearchResult is /api/search's answer: the hits of one page, how many
// assets matched in all, how many of each kind matched with kind= ignored
// (every kind, 0 included: the kind tabs), and the cursor that asks for the
// next page as after=; left out on the last page.
export interface SearchResult {
  total: number;
  counts: Record<string, number>;
  tag_counts?: Record<string, number>;
  hits: Asset[];
  next?: string;
}

// Pack is what names a pack: its key, what pack= takes, its name, and how
// many assets it holds itself (a zip nested in it counts its own).
export interface Pack {
  key: string;
  name: string;
  assets: number;
  error?: string; // why it could not be read
}

// PackRow is a pack in /api/packs, all a row of the packs view shows: a
// Pack's fields, its size, its assets counted by kind, its licence, null
// until confirmed, and up to 4 of its own assets, images first, by path.
export interface PackRow {
  key: string;
  name: string;
  assets: number;
  size: number;
  kinds: Record<string, number>;
  licence: Licence | null;
  samples: PackSample[];
  error?: string; // why it could not be read
}

// PackSample is one of a pack's own assets, for its thumbnail.
export interface PackSample {
  id: string;
  kind: string;
}

// TagEdit is PUT /api/tags's request: burk tag <id> <word>... on the asset
// with id, --remove when remove. its answer is the Asset after the edit.
export interface TagEdit {
  id: string;
  words: string[];
  remove?: boolean;
}

// ThumbUpload is PUT /api/thumbs/<id>'s request: the thumbnail drawn of a
// .glb, .fbx or .obj, a png as base64.
export interface ThumbUpload {
  png: string;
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
  error?: string; // why it could not be read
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

// Games is /api/games's answer: the games folder, absolute, and the games
// in it by name, sorted: the bag's game picker.
export interface Games {
  folder: string;
  games: string[];
}

// ExportRequest is POST /api/export's request: burk export <game> <id>...,
// --dry-run when dry_run. game is a name in the games folder, never a path.
export interface ExportRequest {
  game: string;
  items: ExportItem[];
  dry_run?: boolean;
  trim?: boolean; // burk export --trim
  trim_db?: number;
}

// ExportItem is one asset of an ExportRequest: its id, and its folder inside
// the game's assets, which --to would give; left out, its kind's.
export interface ExportItem {
  id: string;
  to?: string;
}

// ExportPlan is POST /api/export's answer: burk export --json's document,
// the plan as it was run, or as it would run when dry_run.
export interface ExportPlan {
  game: string;
  dry_run: boolean;
  steps: ExportStep[];
}

// ExportStep is one asset of an ExportPlan: its outcome, the file inside the
// game's assets, the asset, and for a conflict the locator of the asset the
// manifest gives the file to.
export interface ExportStep {
  outcome: "new" | "already there" | "conflict";
  file: string;
  id: string;
  pack: string;
  path: string;
  owner?: string;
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
  tag?: string; // single-tag alias, normalized with tags
  tags?: string[]; // repeatable tag filters (AND semantics)
  limit?: number;
  after?: string; // the next of the page before
}

// tagsOfQuery returns the deduplicated, non-empty tag filters of q.
export function tagsOfQuery(q: Pick<SearchQuery, "tag" | "tags">): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (w: string | undefined) => {
    if (w === undefined || w === "" || seen.has(w)) return;
    seen.add(w);
    out.push(w);
  };
  if (q.tags !== undefined) for (const w of q.tags) add(w);
  add(q.tag);
  return out;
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
  for (const tag of tagsOfQuery(query)) params.append("tag", tag);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.after !== undefined) params.set("after", query.after);
  const res = await fetch(`/api/search?${params}`);
  if (res.status === 409) throw new StaleCursor(await errorOf(res));
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as SearchResult;
}

// packs asks /api/packs: every pack, by key.
export async function packs(): Promise<PackRow[]> {
  const res = await fetch("/api/packs");
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as PackRow[];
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

// putThumb sends up as PUT /api/thumbs/<id>, as json; a non-ok answer
// throws the server's error.
export async function putThumb(id: string, up: ThumbUpload): Promise<void> {
  const res = await fetch(`/api/thumbs/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(up),
  });
  if (!res.ok) throw new Error(await errorOf(res));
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

// games asks /api/games: the games folder's games; a non-ok answer throws
// the server's error, which says when config.json names no games folder.
export async function games(): Promise<Games> {
  const res = await fetch("/api/games");
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as Games;
}

// exportPlan sends req as POST /api/export, as json, and returns the plan:
// as it would run when req.dry_run, as it ran otherwise. a non-ok answer
// throws the server's error: a refused folder, a conflict, an unknown game.
export async function exportPlan(req: ExportRequest): Promise<ExportPlan> {
  const res = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as ExportPlan;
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

// Settings is config.json as written: GET /api/settings's answer, and PUT
// /api/settings's request and answer. Both booleans are in every answer;
// a request that leaves either out saves false.
export interface Settings {
  roots: string[];
  games: string;
  theme: string; // system, dark or light
  strip_audio_silence?: boolean;
  hide_dotfiles: boolean;
  audio_trim_db?: number;
}

// CacheRebuild is POST /api/cache/rebuild's answer.
export interface CacheRebuild {
  packs: number;
  assets: number;
}

// ThumbsCleared is POST /api/cache/thumbs/clear's answer.
export interface ThumbsCleared {
  removed: number;
}

export async function settings(): Promise<Settings> {
  return shortlistRequest<Settings>("/api/settings");
}

export async function putSettings(s: Settings): Promise<Settings> {
  return shortlistRequest<Settings>("/api/settings", "PUT", s);
}

export async function rebuildIndex(): Promise<CacheRebuild> {
  return shortlistRequest<CacheRebuild>("/api/cache/rebuild", "POST");
}

export async function clearThumbs(): Promise<ThumbsCleared> {
  return shortlistRequest<ThumbsCleared>("/api/cache/thumbs/clear", "POST");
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

export interface ShortlistSummary {
  name: string;
  note?: string;
  created_at: string;
  closed: boolean;
  picked: number;
  rejected: number;
  pending: number;
}
export interface ShortlistItem {
  id: string;
  locator: string;
  status: string;
  asset?: Asset;
  missing?: boolean;
}
export interface ShortlistDetail {
  name: string;
  note?: string;
  created_at: string;
  closed: boolean;
  items: ShortlistItem[];
}
export interface ShortlistsResponse { shortlists: ShortlistSummary[]; }
export interface ShortlistResponse { shortlist: ShortlistDetail; }
export interface ShortlistDecision { pick: string[]; reject: string[]; reset: string[]; }

// Shortlist requests use the same error handling as the rest of the API.
async function shortlistRequest<T>(path: string, method = "GET", body?: object): Promise<T> {
  const res = await fetch(path, method === "GET" ? {} : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) throw new Error(await errorOf(res));
  return await res.json() as T;
}
const shortlistPath = (name: string) => `/api/shortlists/${encodeURIComponent(name)}`;
// fetchShortlists asks /api/shortlists: the open ones, by name.
export const fetchShortlists = async () => (await shortlistRequest<ShortlistsResponse>("/api/shortlists")).shortlists;
export const loadShortlist = async (name: string) => (await shortlistRequest<ShortlistResponse>(shortlistPath(name))).shortlist;
// decideShortlist sends d as PUT /api/shortlists/<name>/decide and returns the shortlist after it.
export const decideShortlist = async (name: string, d: ShortlistDecision) =>
  (await shortlistRequest<ShortlistResponse>(`${shortlistPath(name)}/decide`, "PUT", d)).shortlist;
