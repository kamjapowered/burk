// detail.ts: one asset's page: its preview as large as fits (an image
// scaled by whole numbers, pixelated, on a checkerboard; an svg only ever
// in an <img>; <audio controls>; a font's sample text through FontFace),
// its facts as burk info prints them, "add to export", and its tags.
import type { Asset } from "./api";

// imageScale is how much an image of width × height is drawn in a box of
// boxWidth × boxHeight: the largest whole number that fits, so pixels stay
// square; an image larger than the box shrinks to fit it instead (under 1).
// an image of unknown size is drawn as it is (1).
export function imageScale(width: number, height: number, boxWidth: number, boxHeight: number): number {
  void [width, height, boxWidth, boxHeight];
  return 0;
}

// factsOf are a's facts, as burk info prints them, in its order: id, kind,
// pack, path, size, then crc32, dimensions (64x64) or duration (0.42s) when
// known. the tags are not among them: the page edits them on their own.
export function factsOf(a: Asset): [string, string][] {
  void a;
  return [];
}

// tagWords are the words typed into the tag field: split at spaces and
// commas, empty ones dropped, otherwise as typed. the server checks each
// and names the one it refuses.
export function tagWords(input: string): string[] {
  void input;
  return [];
}

// previewOf is a's preview: an image's <img> of /raw/<id> on a checkerboard,
// an svg's too (never an <object>, <iframe> or inline <svg>), a sound's
// <audio controls> of /raw/<id>; a font's sample lines are filled once its
// FontFace loads.
export function previewOf(a: Asset): HTMLElement {
  throw new Error(`todo: previewOf ${a.id}`);
}
