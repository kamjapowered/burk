// chosen.ts: the search side's chosen panel, section.chosen: the selected
// asset's name, its facts and its actions (decisions/0015). side.ts keeps
// its place.
import type { Asset, PackInfo } from "./api";
import { actionButton, panel } from "./components";
import { h } from "./dom";
import { baseName, durationText } from "./tile";
import { bagVerb } from "./tray";

// ChosenActions are what the chosen panel's buttons do to its asset.
export interface ChosenActions {
  open: (a: Asset) => void; // open, on enter
  play: (a: Asset) => void; // an audio's play, or stop while it plays, on space
  put: (a: Asset) => void; // put in bag, or take out, on x
}

// kindText is the selected asset's kind fact: the kind, with an image's
// dimensions (image · 11 × 9) or an audio's length (audio · 0.4 s).
export function kindText(a: Asset): string {
  if (a.width !== undefined && a.height !== undefined) return `${a.kind} · ${a.width} × ${a.height}`;
  if (a.duration_ms !== undefined) return `${a.kind} · ${durationText(a.duration_ms)}`;
  return a.kind;
}

// licenceText is a pack's licence fact: its label, else its file's name,
// "no licence file" when confirmed as none, "not confirmed" until it is.
export function licenceText(p: PackInfo): string {
  const l = p.licence;
  if (l === null) return "not confirmed";
  if (l.label !== undefined && l.label !== "") return l.label;
  if (l.file !== undefined) return baseName(l.file);
  return "no licence file";
}

// renderChosen is the selected asset's panel, section.chosen[data-id]: its
// name, dl.facts (kind, pack, licence; p null when the pack could not be
// read), then its actions: an audio's play (stop while playing) on space,
// anything else's open on enter, and put in bag (take out when inBag) on x.
export function renderChosen(a: Asset, p: PackInfo | null, opts: ChosenActions, playing: boolean, inBag = false): HTMLElement {
  const facts = h("dl", { class: "facts" });
  const rows: [string, string][] = [
    ["kind", kindText(a)],
    ["pack", p?.name ?? a.pack_name ?? a.pack],
    ["licence", p === null ? "unknown" : licenceText(p)],
  ];
  for (const [term, value] of rows) facts.append(h("div", { class: "fact" }, h("dt", {}, term), h("dd", {}, value)));
  const section = panel(
    "chosen",
    baseName(a.path),
    null,
    facts,
    h(
      "div",
      { class: "actions" },
      a.kind === "audio" ? actionButton("play", playing ? "stop" : "play", "space", () => opts.play(a)) : actionButton("open", "open", "enter", () => opts.open(a)),
      actionButton("put-in-bag", bagVerb(inBag), "x", () => opts.put(a)),
    ),
  );
  section.setAttribute("data-id", a.id);
  return section;
}
