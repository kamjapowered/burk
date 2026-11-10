// scale.ts: how much an image is drawn, so pixels stay square, and how its
// heading writes it. a slot (tile.ts) and the asset's viewer (viewer.ts)
// both draw by it.

// imageScale is how much an image of width × height is drawn in a box of
// boxWidth × boxHeight: the largest whole number that fits, so pixels stay
// square; an image larger than the box shrinks to fit it instead (under 1).
// an image of unknown size is drawn as it is (1).
export function imageScale(width: number, height: number, boxWidth: number, boxHeight: number): number {
  if (width <= 0 || height <= 0) return 1;
  const fit = Math.min(boxWidth / width, boxHeight / height);
  return fit >= 1 ? Math.floor(fit) : fit;
}

// scaleText is an image's scale as its heading writes it: ×36, ×1, ×0.65.
export function scaleText(k: number): string {
  return `×${Number(k.toFixed(2))}`;
}
