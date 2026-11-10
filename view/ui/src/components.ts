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

// KEY_OF is the KeyboardEvent key a legend's keycap stands for, when its
// name is not that key; "arrows" does →, the next slot.
const KEY_OF: Record<string, string> = { arrows: "ArrowRight", "←": "ArrowLeft", "→": "ArrowRight", enter: "Enter", space: " ", esc: "Escape" };

// pressKey does key as the keyboard does on the page: whatever holds the
// focus (find, say) lets it go, then a keydown on the document, where the
// screen's keys are answered, so a keycap and its key cannot differ.
export function pressKey(key: string): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: KEY_OF[key] ?? key, bubbles: true, cancelable: true }));
}

// actionButton is a framed, pressable button with its key's keycap, after
// its words: put in bag x.
export function actionButton(cls: string, text: string, key: string, run: () => void): HTMLElement {
  return h("button", { type: "button", class: `${cls} button frame pressable`, onclick: () => run() }, text, keycap(key));
}

// keyHint is a line naming a key with no keycap to press: div.key, its
// keycap, then what the key does (elsewhere).
export function keyHint(key: string, does: string): HTMLElement {
  return h("div", { class: "key" }, keycap(key), h("span", { class: "key-does" }, does));
}

// keyRow is one line of a keys legend: div.key, its keycap a
// button.keycap that presses the key, then what the key does. the button
// never takes the focus (tabindex -1, its mousedown's default prevented):
// focused, a later enter or space would press it again. the keyboard has
// the keys themselves.
export function keyRow(key: string, does: string): HTMLElement {
  const cap = h("button", {
    type: "button",
    class: "keycap frame pressable",
    tabindex: "-1",
    onmousedown: (e: Event) => e.preventDefault(),
    onclick: () => pressKey(key),
  }, key);
  return h("div", { class: "key" }, cap, h("span", { class: "key-does" }, does));
}

// setKeyDoes says does on the row of key in the keys legend legend.
export function setKeyDoes(legend: HTMLElement, key: string, does: string): void {
  for (const row of legend.querySelectorAll(".key")) {
    if (row.querySelector(".keycap")?.textContent === key) row.querySelector(".key-does")?.replaceChildren(does);
  }
}

// panel is a framed section of the side or the main column: its class, an
// h2 heading (with what sits at its right, a count), and its children.
export function panel(cls: string, heading: string, aside: Child | null, ...children: Child[]): HTMLElement {
  const head = h("div", { class: "heading" }, h("h2", {}, heading));
  if (aside !== null) head.append(aside);
  return h("section", { class: `${cls} frame` }, head, ...children);
}
