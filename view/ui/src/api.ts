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
  tags?: string[]; // from /api/assets/{id}
}

// SearchResult is /api/search's answer: the hits of one page, and how many
// assets matched in all.
export interface SearchResult {
  total: number;
  hits: Asset[];
}

// ErrorBody is every error's answer, with a 4xx or 5xx status.
export interface ErrorBody {
  error: string;
}

// SearchQuery is what the search bar asks: words, and the filters set.
export interface SearchQuery {
  q: string;
  kind?: string;
  pack?: string;
  limit?: number;
}

// search asks /api/search; a non-ok answer throws the server's error.
export async function search(query: SearchQuery): Promise<SearchResult> {
  const params = new URLSearchParams({ q: query.q });
  if (query.kind !== undefined) params.set("kind", query.kind);
  if (query.pack !== undefined) params.set("pack", query.pack);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  const res = await fetch(`/api/search?${params}`);
  if (!res.ok) throw new Error(await errorOf(res));
  return (await res.json()) as SearchResult;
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
