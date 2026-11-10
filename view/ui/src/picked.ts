// picked.ts: section.picked, the panel shown while two or more slots are
// picked (decisions/0025): "n picked", what they are, and one button that
// puts them all in the bag, or takes them all out when it holds them all.
// the search's side shows it in the chosen panel's place, the pack page's
// side above about.
import { KINDS, type Asset } from "./api";
import { numberText } from "./bar";
import { actionButton, panel } from "./components";
import { h } from "./dom";
import { bagVerb } from "./tray";

// pickedText is section.picked's heading: "3 picked".
export function pickedText(n: number): string {
  return `${numberText(n)} picked`;
}

// pickedVerb is what x does to the picked: "take out" when the bag holds
// every one, else "put in bag".
export function pickedVerb(assets: Asset[], inBag: (id: string) => boolean): string {
  return bagVerb(assets.length > 0 && assets.every((a) => inBag(a.id)));
}

// kindsText is the picked's kinds fact, each with its count, in KINDS'
// order: "3 image, 1 audio".
export function kindsText(assets: Asset[]): string {
  const counts = new Map<string, number>();
  for (const a of assets) counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1);
  const order = [...KINDS, ...[...counts.keys()].filter((k) => !(KINDS as readonly string[]).includes(k))];
  return order.flatMap((k) => (counts.has(k) ? [`${numberText(counts.get(k) ?? 0)} ${k}`] : [])).join(", ");
}

// packsText is the picked's packs fact: the one pack's name, else "n packs".
export function packsText(assets: Asset[]): string {
  const keys = new Set(assets.map((a) => a.pack));
  if (keys.size !== 1) return `${numberText(keys.size)} packs`;
  return assets[0].pack_name ?? assets[0].pack;
}

// renderPicked is section.picked: its heading, dl.facts (kinds, packs),
// and the button doing verb on x, put.
export function renderPicked(assets: Asset[], verb: string, put: () => void): HTMLElement {
  const facts = h("dl", { class: "facts" });
  const rows: [string, string][] = [
    ["kinds", kindsText(assets)],
    ["packs", packsText(assets)],
  ];
  for (const [term, value] of rows) facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  return panel("picked", pickedText(assets.length), null, facts, h("div", { class: "actions" }, actionButton("put-in-bag", verb, "x", put)));
}
