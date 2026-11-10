// side.ts: the search screen's side column, aside.side (decisions/0013,
// design/ui.md): the selected asset while a slot is selected, the bag, and
// the keys that work there. a bag slot is picked by a click (its slot in
// the grid, or its asset in the chosen panel), opened by a double click,
// and taken out by its corner's button.
import { KINDS, type Asset, type PackInfo } from "./api";
import { numberText } from "./bar";
import { icon, keycap, keyRow, panel, type IconName } from "./components";
import { h } from "./dom";
import { baseName, durationText, thumbOf } from "./tile";
import { bagVerb } from "./tray";

// SideOptions are what the side calls out to and reads from.
export interface SideOptions {
  open: (a: Asset) => void; // the selected asset's open
  play: (a: Asset) => void; // an audio's play, or stop while it plays
  put: (a: Asset) => void; // its put in bag, or take out
  inBag?: (id: string) => boolean; // whether the bag holds id; never when left out
  pick?: (id: string) => boolean; // selects a bag slot's in the grid, saying whether it holds it; it never does when left out
  takeOut?: (id: string) => void; // takes a bag slot's out of the bag; no take out when left out
  putPicked?: (assets: Asset[]) => void; // puts the picked in the bag, or takes them out
  follow: (path: string) => void; // an in-app link
  packInfo: (key: string) => Promise<PackInfo>; // the pack's name and licence
  asset: (id: string) => Promise<Asset>; // a bag slot's asset not seen yet
}

// Side is aside.side and what the screen tells it.
export interface Side {
  readonly element: HTMLElement;
  choose(a: Asset | null): void; // the selected slot's asset, or none
  playing(id: string | null): void; // the asset whose sound plays now, or none
  forgetPacks(): void; // the packs' names and licences are asked again
  packOf(key: string): Promise<PackInfo | null>; // the pack's, asked once until forgotten; null when it failed
  showBag(ids: string[]): void; // the bag's ids, in the order put in
  showKeys(results: boolean): void; // whether the grid holds results
  // showPicked is the grid's picked assets: two or more show section.picked
  // in the chosen panel's place, "n picked" and put in bag (take out
  // when the bag holds them all) on x; fewer give the place back.
  showPicked(assets: Asset[]): void;
  // shown is the asset the chosen panel shows while the side is in the
  // page, the one its keys act on; null else.
  readonly shown: Asset | null;
}

// BAG_SLOTS is how many slots the bag shows at least: two rows of five.
export const BAG_SLOTS = 10;

// RESULT_KEYS are the keys that work while the grid holds results; with
// none, only / does. x's row says bagVerb of the asset it acts on.
export const RESULT_KEYS: [string, string][] = [
  ["/", "find"],
  ["arrows", "move"],
  ["enter", "open"],
  ["space", "play"],
  ["x", "put in bag"],
];

// pickedText is section.picked's heading: "3 picked".
export function pickedText(_n: number): string {
  return "";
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

// bagSlotCount is how many slots a bag of n shows: BAG_SLOTS, or whole rows
// of five past it.
export function bagSlotCount(n: number): number {
  return Math.max(BAG_SLOTS, Math.ceil(n / 5) * 5);
}

// action is a framed, pressable button with its key's keycap.
function action(cls: string, text: string, key: string, run: () => void): HTMLElement {
  return h("button", { type: "button", class: `${cls} button frame pressable`, onclick: () => run() }, text, keycap(key));
}

// renderChosen is the selected asset's panel, section.chosen[data-id]: its
// name, dl.facts (kind, pack, licence; p null when the pack could not be
// read), then its actions: an audio's play (stop while playing) on space,
// anything else's open on enter, and put in bag (take out when inBag) on x.
export function renderChosen(a: Asset, p: PackInfo | null, opts: Pick<SideOptions, "open" | "play" | "put">, playing: boolean, inBag = false): HTMLElement {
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
      a.kind === "audio" ? action("play", playing ? "stop" : "play", "space", () => opts.play(a)) : action("open", "open", "enter", () => opts.open(a)),
      action("put-in-bag", bagVerb(inBag), "x", () => opts.put(a)),
    ),
  );
  section.setAttribute("data-id", a.id);
  return section;
}

// bagFace is what a bag slot shows of a: an image its thumbnail on the
// checkerboard, a font Aa, anything else its kind's glyph.
export function bagFace(a: Asset): Node {
  if (a.kind === "image") return thumbOf(a, baseName(a.path), 40);
  if (a.kind === "font") return h("span", { class: "bag-font" }, "Aa");
  return icon((KINDS as readonly string[]).includes(a.kind) ? (a.kind as IconName) : "other");
}

// bagSlot is one place in the bag: empty, or an asset's face.
export function bagSlot(id: string | null, a: Asset | undefined): HTMLElement {
  if (id === null) return h("div", { class: "bag-slot frame" });
  const face = a === undefined ? [] : [bagFace(a)];
  const cls = a?.kind === "image" ? "bag-slot frame filled image" : "bag-slot frame filled";
  return h("div", { class: cls, "data-id": id, title: a === undefined ? id : baseName(a.path) }, ...face);
}

// createSide returns the side with the bag empty and the start's keys.
export function createSide(opts: SideOptions): Side {
  const element = h("aside", { class: "side" });
  const known = new Map<string, Asset>();
  // packsRead holds each pack's answer, asked once: every api request
  // refreshes the index, and arrows move the selection slot by slot.
  const packsRead = new Map<string, Promise<PackInfo | null>>();
  let chosenAsset: Asset | null = null;
  let chosenPack: PackInfo | null = null;
  let playingID: string | null = null;
  let chosen: HTMLElement | null = null;
  // current is the asset the keys act on: the selected slot's, else the
  // chosen panel's, given at once while its pack is still read.
  let current: Asset | null = null;
  let results = false;
  let bag = h("section", {});
  let keys = h("section", {});
  const inBag = (id: string) => opts.inBag?.(id) === true;
  // choosing counts the choices: a pack that lands for an older one is dropped.
  let choosing = 0;
  let bagging = 0;

  // place holds the chosen panel's place while none is shown, as tall as
  // it (side.css): the bag under it never moves, so a double click's second
  // press lands on the slot the first one picked.
  const place = h("div", { class: "chosen-place", "aria-hidden": "true" });

  function draw(): void {
    element.replaceChildren(chosen ?? place, bag, keys);
  }

  // drawChosen draws the chosen panel of the asset it shows again.
  function drawChosen(): void {
    if (chosenAsset !== null) chosen = renderChosen(chosenAsset, chosenPack, opts, playingID === chosenAsset.id, inBag(chosenAsset.id));
  }

  function drawKeys(): void {
    const x = bagVerb(current !== null && inBag(current.id));
    const rows = (results ? RESULT_KEYS : RESULT_KEYS.slice(0, 1)).map(([k, d]): [string, string] => [k, k === "x" ? x : d]);
    keys = panel("keys", "keys", null, ...rows.map(([k, d]) => keyRow(k, d)));
    draw();
  }

  function openBagged(id: string): void {
    const a = known.get(id);
    if (a !== undefined) opts.open(a);
    else opts.follow(`/a/${encodeURIComponent(id)}`);
  }

  // pickBagged shows id: its slot selected in the grid when the grid
  // holds it, else its asset in the chosen panel, no slot selected.
  function pickBagged(id: string): void {
    if (opts.pick?.(id) === true) return;
    const a = known.get(id);
    if (a !== undefined) side.choose(a);
  }

  // takeOutAt takes out the index-th held slot's id. from the keyboard
  // (a click of detail 0) the focus moves to the take out now in its place,
  // else the one before it, else the bag's heading; a mouse's second click
  // (a double click) takes out nothing more.
  function takeOutAt(e: MouseEvent, id: string, index: number, takeOut: (id: string) => void): void {
    e.stopPropagation();
    if (e.detail > 1) return;
    takeOut(id);
    if (e.detail !== 0) return;
    (takeOuts[Math.min(index, takeOuts.length - 1)] ?? bagHeading).focus();
  }

  // heldSlot is the index-th held slot, id's, with its listeners and its
  // take out, a button in the corner, always shown.
  function heldSlot(id: string, index: number): HTMLElement {
    const el = bagSlot(id, known.get(id));
    el.addEventListener("click", () => pickBagged(id));
    el.addEventListener("dblclick", () => openBagged(id));
    const takeOut = opts.takeOut;
    if (takeOut === undefined) return el;
    const out = h("button", {
      type: "button",
      class: "take-out",
      title: "take out",
      "aria-label": "take out",
      onclick: (e: Event) => takeOutAt(e as MouseEvent, id, index, takeOut),
      ondblclick: (e: Event) => e.stopPropagation(),
    }, h("span", { class: "take-out-face" }, icon("remove")));
    el.append(out);
    takeOuts.push(out);
    return el;
  }

  // takeOuts are the bag's take outs, in order; bagHeading its h2, which
  // takes the focus when a take out leaves no other.
  let takeOuts: HTMLElement[] = [];
  let bagHeading = h("h2", {});

  function drawBag(ids: string[]): void {
    takeOuts = [];
    const slots: HTMLElement[] = [];
    for (let i = 0; i < bagSlotCount(ids.length); i++) slots.push(i < ids.length ? heldSlot(ids[i], i) : bagSlot(null, undefined));
    const go = h("a", { class: "export-link button frame pressable primary", href: "/export", onclick: (e: Event) => {
      e.preventDefault();
      opts.follow("/export");
    } }, "export to a game");
    bagHeading = h("h2", { tabindex: "-1" }, "bag");
    const head = h("div", { class: "heading" }, bagHeading, h("span", { class: "bag-count" }, numberText(ids.length)));
    bag = h("section", { class: "bag frame" }, head, h("div", { class: "bag-grid" }, ...slots), go);
    draw();
  }

  const side: Side = {
    element,
    get shown() {
      return element.isConnected && chosen !== null ? chosenAsset : null;
    },
    choose(a: Asset | null): void {
      const mine = ++choosing;
      current = a;
      drawKeys();
      if (a === null) {
        chosen = null;
        chosenAsset = null;
        draw();
        return;
      }
      known.set(a.id, a);
      void side.packOf(a.pack).then((p) => {
        if (mine !== choosing) return;
        chosenAsset = a;
        chosenPack = p;
        drawChosen();
        draw();
      });
    },
    playing(id: string | null): void {
      playingID = id;
      if (chosenAsset === null || chosenAsset.kind !== "audio") return;
      drawChosen();
      draw();
    },
    packOf(key: string): Promise<PackInfo | null> {
      let read = packsRead.get(key);
      if (read === undefined) {
        read = opts.packInfo(key).then(
          (p) => p,
          () => {
            packsRead.delete(key);
            return null;
          },
        );
        packsRead.set(key, read);
      }
      return read;
    },
    forgetPacks(): void {
      packsRead.clear();
    },
    showBag(ids: string[]): void {
      const mine = ++bagging;
      drawChosen();
      drawBag(ids);
      drawKeys();
      const missing = ids.filter((id) => !known.has(id));
      if (missing.length === 0) return;
      void Promise.all(missing.map((id) => opts.asset(id).then((a) => known.set(a.id, a), () => undefined))).then(() => {
        if (mine === bagging) drawBag(ids);
      });
    },
    showPicked(_assets: Asset[]): void {},
    showKeys(on: boolean): void {
      results = on;
      drawKeys();
    },
  };
  side.showBag([]);
  side.showKeys(false);
  return side;
}
