// header.ts: the toolbar on every view (decisions/0033 §1), which never
// moves: the logo, the search (its filters as tokens, its scope) and the
// four slots, assets, packs, bag and settings.
import { appLink, pixelIcon, sprite, type PixelName } from "./components";
import { h } from "./dom";
import type { Scope } from "./scope";

// BarOptions are what the bar calls out to.
export interface BarOptions {
  find: (words: string) => void; // enter in the search
  typed: (words: string) => void; // the search changed
  scoped: (scope: Scope) => void; // a scope was clicked
  follow: (path: string) => void; // an in-app link
}

// Bar is the header.bar, and the parts the views change.
export interface Bar {
  readonly element: HTMLElement;
  readonly words: HTMLInputElement; // the search's input
  readonly scope: Scope;
  showTokens(tokens: HTMLElement[]): void; // the search's filters, before its words
  showView(view: ViewName | ""): void; // the slot whose view is shown
  countBag(n: number): void;
}

// ViewName is a slot's name, which its link says.
export type ViewName = "assets" | "packs" | "bag" | "settings";

const SLOTS: [ViewName, string, PixelName][] = [
  ["assets", "/", "coins"],
  ["packs", "/packs", "zip_folder"],
  ["bag", "/export", "loot_bag"],
  ["settings", "/settings", "gear"],
];

// badgeText is the bag's count in its slot's corner, capped so that it
// never grows past it.
export function badgeText(n: number): string {
  return n > 99 ? "99+" : String(n);
}

// createBar builds the bar: the bag empty, the scope this view.
export function createBar(opts: BarOptions): Bar {
  const words = h("input", {
    type: "search",
    "aria-label": "search",
    oninput: () => opts.typed(words.value),
    onkeydown: (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === "Enter") opts.find(words.value);
    },
  });
  const tokens = h("span", { class: "tokens" });
  let scope: Scope = "this view";
  const scopes = (["all", "this view"] as const).map((name) => {
    const el = h("button", { type: "button", class: "scope", onclick: () => {
      scope = name;
      pressed();
      opts.scoped(name);
    } }, name);
    return { name, el };
  });
  const pressed = () => {
    for (const s of scopes) s.el.setAttribute("aria-pressed", String(s.name === scope));
  };
  pressed();
  const count = h("span", { class: "counter-n" });
  const slots = SLOTS.map(([name, path, glyph]) => {
    const link = appLink(path, { class: "slot", "aria-label": name, title: name }, opts.follow, h("span", { class: "slot-face frame" }, pixelIcon(glyph)));
    if (name === "bag") {
      link.setAttribute("data-counter", "bag");
      link.append(count);
    }
    return { name, link };
  });
  const bar: Bar = {
    element: h(
      "header",
      { class: "bar", "data-zone": "toolbar" },
      appLink("/", { class: "logo" }, opts.follow, sprite("jar"), h("span", {}, "burk")),
      h("div", { class: "search frame" }, pixelIcon("magnifier"), tokens, words, h("span", { class: "scopes", role: "group", "aria-label": "scope" }, ...scopes.map((s) => s.el))),
      h("nav", {}, ...slots.map((s) => s.link)),
    ),
    words,
    get scope() {
      return scope;
    },
    showTokens: (shown) => tokens.replaceChildren(...shown),
    showView(view): void {
      for (const s of slots) {
        if (s.name === view) s.link.setAttribute("aria-current", "page");
        else s.link.removeAttribute("aria-current");
      }
    },
    countBag(n: number): void {
      count.replaceChildren(badgeText(n));
      count.hidden = n === 0;
    },
  };
  bar.countBag(0);
  return bar;
}
