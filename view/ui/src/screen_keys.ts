// screen_keys.ts: the keys pressed on the document, as each screen answers
// them (docs/design.md): on an audition its decisions and steps; on an asset its steps and its own keys, esc back;
// elsewhere / to find; esc collapses a range picked, else leaves a pack or
// the export screen; on a grid x, space, enter and the arrows, shift with
// an arrow picking a range (decisions/0025).
import type { Asset } from "./api";
import { focusedKey } from "./dom";
import { keyOfPackPath } from "./pack";

// ScreenKeys are what the keys act on.
export interface ScreenKeys {
  grid: { key(key: string, extend?: boolean): boolean; readonly selected: number; readonly selectedAsset: Asset | null; readonly picked: Asset[] };
  side: { readonly shown: Asset | null };
  bag: { toggle(id: string): void; togglePicked(ids: string[]): void };
  stepper: { key(key: string): boolean };
  assetPage: () => { key(key: string): boolean } | null;
  auditionPage: () => { key(key: string): boolean } | null;
  find: HTMLElement;
  play: (a: Asset) => void;
  open: (a: Asset) => void;
  back: () => void;
}

// listenScreenKeys answers the keys on the document, the browser's own
// (ctrl, cmd, alt, and those of the field focused) left to it.
export function listenScreenKeys(k: ScreenKeys): void {
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || focusedKey(e)) return;
    if (answer(k, e)) e.preventDefault();
  });
}

// answer does what e's key does on the screen shown, and says whether it did.
function answer(k: ScreenKeys, e: KeyboardEvent): boolean {
  const { grid } = k;
  if (location.pathname.startsWith("/shortlists/")) return k.auditionPage()?.key(e.key) ?? false;
  if (location.pathname === "/shortlists") return false;
  if (location.pathname.startsWith("/a/")) {
    if (e.key === "Escape") k.back();
    else if (!k.stepper.key(e.key) && k.assetPage()?.key(e.key) !== true) return false;
    return true;
  }
  if (e.key === "/") {
    k.find.focus();
    return true;
  }
  const leaves = location.pathname === "/export" || keyOfPackPath(location.pathname) !== null;
  if (e.key === "Escape" && location.pathname !== "/export" && grid.key("Escape")) return true;
  if (e.key === "Escape" && leaves) {
    k.back();
    return true;
  }
  if (location.pathname === "/export") return false;
  // the keys act on the selected slot, or on what the chosen panel shows
  // with none selected: a bag slot the grid lacks; x on every one picked.
  const a = grid.selectedAsset ?? k.side.shown;
  if (e.key === "x") {
    const many = grid.picked;
    if (many.length > 1) k.bag.togglePicked(many.map((p) => p.id));
    else if (a !== null) k.bag.toggle(a.id);
    return true;
  }
  if (e.key === " " && a !== null && a.kind === "audio") {
    k.play(a);
    return true;
  }
  if (e.key === "Enter" && grid.selected < 0 && a !== null) {
    k.open(a);
    return true;
  }
  return grid.key(e.key, e.shiftKey);
}
