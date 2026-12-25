// components.ts: the small parts several screens share: the glyphs, a
// button, a labelled field, an in-app link and a framed panel. a glyph is
// one colour, drawn in the text's (a css mask over currentColor); a sprite
// keeps its own colours. both are /sprites/<name>.svg, set by style.css,
// never an <img>: an img in a slot is the asset's own thumbnail.
import { h, type Attrs, type Child } from "./dom";

// ICONS are the drawn glyphs: the all tab, each kind, remove, and open (a
// link to a file in a tab of its own).
export const ICONS = ["all", "image", "audio", "font", "model", "archive", "other", "remove", "open"] as const;
export type IconName = (typeof ICONS)[number];

// PixelName is a 16 × 16 pixel icon of the toolbars (decisions/0033).
export type PixelName = "magnifier" | "coins" | "zip_folder" | "loot_bag" | "gear" | "expand" | "copy" | "play" | "pause" | "loop" | "trim";

// icon is span.icon.icon-<name>, its glyph drawn in the text's colour.
export function icon(name: IconName): HTMLElement {
  return h("span", { class: `icon icon-${name}`, "aria-hidden": "true" });
}

// kindIcon is the glyph of a kind, other's for one burk does not know.
export function kindIcon(kind: string): HTMLElement {
  return icon((ICONS as readonly string[]).includes(kind) ? (kind as IconName) : "other");
}

// pixelIcon is span.pixel-icon[data-icon=name], drawn at 2× its pixels, at
// 1× in an iconButton.
export function pixelIcon(name: PixelName): HTMLElement {
  return h("span", { class: "pixel-icon", "data-icon": name, "aria-hidden": "true" });
}

// sprite is the logo's jar or the bag's mark, in their colours.
export function sprite(name: "jar" | "bag"): HTMLElement {
  return h("span", { class: `sprite sprite-${name}`, "aria-hidden": "true" });
}

// button is a framed, pressable button of class cls saying text.
export function button(cls: string, text: string, run: () => void): HTMLButtonElement {
  return h("button", { type: "button", class: `${cls} button frame pressable`, onclick: () => run() }, text);
}

// iconButton is a square framed button named name, showing face.
export function iconButton(cls: string, name: string, face: Node, run: () => void): HTMLButtonElement {
  return h("button", { type: "button", class: `${cls} icon-button frame`, "aria-label": name, title: name, onclick: () => run() }, face);
}

// field is a labelled field: label.field.frame, its .field-label, then the
// control and what follows it.
export function field(label: string, ...children: Child[]): HTMLElement {
  return h("label", { class: "field frame" }, h("span", { class: "field-label" }, label), ...children);
}

// selectField is select in a field's frame, its arrow after it.
export function selectField(select: HTMLSelectElement): HTMLElement {
  return h("span", { class: "field frame select-field" }, select, h("span", { class: "field-arrow", "aria-hidden": "true" }, "▾"));
}

// plainClick says a click is the app's: the primary button with no
// modifier. any other is the browser's, which opens the link in a new tab.
export function plainClick(e: Event): boolean {
  return e instanceof MouseEvent && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}

// appLink is a link to another of the app's pages, followed in place.
export function appLink(path: string, attrs: Attrs, follow: (path: string) => void, ...children: Child[]): HTMLAnchorElement {
  return h("a", { ...attrs, href: path, onclick: (e: Event) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    follow(path);
  } }, ...children);
}

// panel is a framed section: its class, an h2 heading and its children.
export function panel(cls: string, heading: string, ...children: Child[]): HTMLElement {
  return h("section", { class: `${cls} frame` }, h("div", { class: "heading" }, h("h2", {}, heading)), ...children);
}
