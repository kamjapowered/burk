// components.ts: the small parts of decisions/0013 that several screens
// share: the keycap, a key's row, an icon and a sprite. an icon is one of
// the one-colour glyphs, drawn in the text's colour (a css mask over
// currentColor); a sprite one of the coloured ones (jar, coin, bag). both
// are /sprites/<name>.svg, figma's placeholder drawings, set by style.css,
// never an <img>: an img in a slot is the asset's own thumbnail.
import { h, type Child } from "./dom";

// ICONS are the one-colour glyphs: the all tab, each kind, remove, and
// open (a link to a file in a tab of its own).
export const ICONS = ["all", "image", "audio", "font", "model", "archive", "other", "remove", "open"] as const;
export type IconName = (typeof ICONS)[number];

// SPRITES are the coloured ones: the logo's and packs' jar, the assets'
// coin, the bag.
export type SpriteName = "jar" | "coin" | "bag";

// icon is span.icon.icon-<name>, its glyph drawn in the text's colour.
export function icon(name: IconName): HTMLElement {
  return h("span", { class: `icon icon-${name}`, "aria-hidden": "true" });
}

// sprite is span.sprite.sprite-<name>, the coloured drawing.
export function sprite(name: SpriteName): HTMLElement {
  return h("span", { class: `sprite sprite-${name}`, "aria-hidden": "true" });
}

// keycap is a key as the screen draws it: span.keycap.frame.pressable.
export function keycap(key: string): HTMLElement {
  return h("span", { class: "keycap frame pressable" }, key);
}

// keyRow is one line of a keys legend: div.key, its keycap, then what the
// key does.
export function keyRow(key: string, does: string): HTMLElement {
  return h("div", { class: "key" }, keycap(key), h("span", { class: "key-does" }, does));
}

// panel is a framed section of the side or the main column: its class, an
// h2 heading (with what sits at its right, a count), and its children.
export function panel(cls: string, heading: string, aside: Child | null, ...children: Child[]): HTMLElement {
  const head = h("div", { class: "heading" }, h("h2", {}, heading));
  if (aside !== null) head.append(aside);
  return h("section", { class: `${cls} frame` }, head, ...children);
}
