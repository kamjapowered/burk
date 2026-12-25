// detail.ts: what the inspector says of an asset: its marks (dimensions,
// length or extension, size, licence), its size in words, the words typed
// into its tag field; and reading it with its pack.
import { asset, type Asset, type Licence, type PackInfo } from "./api";
import { baseName, durationText, extensionText } from "./tile";

export { imageScale, scaleText } from "./scale";
export { previewOf } from "./viewer";

// shapeText is an asset's first mark: an image's 11 × 9, a sound's 0.4 s,
// else the file's extension, with no dot.
export function shapeText(a: Asset): string {
  if (a.width !== undefined && a.height !== undefined) return `${a.width} × ${a.height}`;
  if (a.duration_ms !== undefined) return durationText(a.duration_ms);
  return extensionText(baseName(a.path), a.kind).replace(/^\./, "");
}

// licenceText is a licence in a word or two: its label, else its file's
// name; "no licence file" when confirmed as none, "unconfirmed" until it is.
export function licenceText(l: Licence | null): string {
  if (l === null) return "unconfirmed";
  if (l.label !== undefined && l.label !== "") return l.label;
  if (l.file !== undefined && l.file !== "") return baseName(l.file);
  return "no licence file";
}

// licenceLook is the class that colours a licence's mark (css/controls.css).
export function licenceLook(l: Licence | null): "confirmed" | "unconfirmed" {
  return l === null ? "unconfirmed" : "confirmed";
}

// sizeText is a size in words: bytes under 1 KB (412 B), then KB, MB, GB of
// 1024, one decimal under 10 (6.2 KB), whole from 10 (18 KB).
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  let n = bytes / 1024;
  let unit = "KB";
  for (const next of ["MB", "GB"]) {
    if (n < 1024) break;
    n /= 1024;
    unit = next;
  }
  return n < 10 ? `${n.toFixed(1)} ${unit}` : `${Math.round(n)} ${unit}`;
}

// tagWords are the words typed into a tag field: split at spaces and
// commas, empty ones dropped, otherwise as typed. the server checks each
// and names the one it refuses.
export function tagWords(input: string): string[] {
  return input.split(/[\s,]+/).filter((w) => w !== "");
}

// readAsset reads the asset id and its pack (packOf, null when it failed):
// beside it when hint, the asset as a grid holds it, names the pack, else after.
export async function readAsset(id: string, hint: Asset | null, packOf: (key: string) => Promise<PackInfo | null>): Promise<[Asset, PackInfo | null]> {
  const [a, hinted] = await Promise.all([asset(id), hint?.id === id ? packOf(hint.pack) : null]);
  return [a, hinted !== null && hinted.key === a.pack ? hinted : await packOf(a.pack)];
}
