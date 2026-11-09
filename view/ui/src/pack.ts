// pack.ts: the pack page (/p/<key>): the pack's facts, its assets as a
// grid, its licence (the confirmed one, or the candidates to confirm), its
// tags, and the packs nested in it. the key travels as one escaped path
// segment, as /api/packs/<key> takes it.

// packPath is the page url of the pack with key: /p/ and the key escaped
// as one segment, its / as %2F.
export function packPath(key: string): string {
  void key;
  return "/p/";
}

// keyOfPackPath is the key a pack page's location.pathname names, null
// when it is no pack page.
export function keyOfPackPath(pathname: string): string | null {
  void pathname;
  return null;
}
