// header.ts: the bar on every screen (decisions/0013, docs/design.md): the
// logo, the find field (its / key; it searches as it is typed into), the pack select, and four counters:
// coins (the assets in the index), jars (its packs) and the bag, whose
// counter opens /export; the shortlist counter opens /shortlists.
import type { Pack } from "./api";
import { numberText } from "./bar";
import { keycap, sprite, type SpriteName } from "./components";
import { h, type Child } from "./dom";

// BarOptions are what the bar calls out to.
export interface BarOptions {
  find: (words: string) => void; // enter in the find field
  typed: (words: string) => void; // the find field changed
  follow: (path: string) => void; // an in-app link
}

// Bar is the header.bar, and the parts the screens change.
export interface Bar {
  readonly element: HTMLElement;
  readonly words: HTMLInputElement; // the find field's input
  showPacks(packs: Pack[]): void; // the coins and jars
  showPackFilter(filter: HTMLElement): void; // the pack select, a select.pack-filter
  countBag(n: number): void;
  countShortlists(n: number): void;
}

// field is a labelled field: label.field.frame, its .field-label, then the
// control and what follows it.
export function field(label: string, ...children: Child[]): HTMLElement {
  return h("label", { class: "field frame" }, h("span", { class: "field-label" }, label), ...children);
}

// counter is a .counter[data-counter=name]: its sprite, .counter-n and
// .counter-label.
function counter(name: string, item: SpriteName, label: string, n: HTMLElement): HTMLElement {
  return h(
    "span",
    { class: "counter", "data-counter": name },
    sprite(item),
    h("span", { class: "counter-text" }, n, h("span", { class: "counter-label" }, label)),
  );
}

// createBar builds the bar; its counters say 0 until told.
export function createBar(opts: BarOptions): Bar {
  const words = h("input", {
    type: "search",
    "aria-label": "find",
    oninput: () => opts.typed(words.value),
    onkeydown: (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === "Enter") opts.find(words.value);
    },
  });
  const packSlot = h("span", { class: "field-control" });
  const assets = h("span", { class: "counter-n" }, "0");
  const jars = h("span", { class: "counter-n" }, "0");
  const shortlists = h("span", { class: "counter-n" }, "0");
  const bag = h("span", { class: "counter-n" }, "0");
  const element = h(
    "header",
    { class: "bar" },
    h("a", { class: "logo", href: "/", onclick: link(opts, "/") }, sprite("jar"), h("span", { class: "logo-name" }, "burk")),
    field("find", words, keycap("/")),
    field("pack", packSlot, h("span", { class: "field-arrow", "aria-hidden": "true" }, "▾")),
    counter("assets", "coin", "assets", assets),
    counter("packs", "jar", "packs", jars),
    h("a", { class: "counter-link", href: "/shortlists", onclick: link(opts, "/shortlists") }, counter("shortlists", "jar", "shortlists", shortlists)),
    h("a", { class: "counter-link", href: "/export", onclick: link(opts, "/export") }, counter("bag", "bag", "in bag", bag)),
  );
  return {
    element,
    words,
    showPacks(packs: Pack[]): void {
      assets.replaceChildren(numberText(packs.reduce((n, p) => n + p.assets, 0)));
      jars.replaceChildren(numberText(packs.length));
    },
    showPackFilter(filter: HTMLElement): void {
      packSlot.replaceChildren(filter);
    },
    countShortlists(n: number): void { shortlists.replaceChildren(numberText(n)); },
    countBag(n: number): void {
      bag.replaceChildren(numberText(n));
    },
  };
}

// link is an in-app link's click: followed in place, not loaded again.
function link(opts: BarOptions, path: string): EventListener {
  return (e: Event) => {
    e.preventDefault();
    opts.follow(path);
  };
}
