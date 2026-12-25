// asset_copy.ts: the sidebar's copy (decisions/0024): the burk export line an
// agent runs for the asset, its id in it. the clipboard is a secure
// context's, which localhost is (decisions/0007); a refused write is said
// on the sidebar's error line.
import type { Asset } from "./api";
import { h, type Child } from "./dom";

// COPIED_MS is how long a copy button says copied before its own words again.
export const COPIED_MS = 1500;

// GAME_HOLE and FOLDER_HOLE stand in the export line for what the owner has
// not chosen: the game while none is, the folder of a kind with none of its own.
export const GAME_HOLE = "<game>";
export const FOLDER_HOLE = "<folder>";

// NO_CLIPBOARD is said when the page has no clipboard to write to.
export const NO_CLIPBOARD = "could not copy: the clipboard is not available here";

// shellWord is word as a posix shell reads it back: as is when it holds
// only [A-Za-z0-9._/-], else in single quotes, a ' inside as '\''.
export function shellWord(word: string): string {
  if (/^[A-Za-z0-9._/-]+$/.test(word)) return word;
  return `'${word.replaceAll("'", `'\\''`)}'`;
}

// exportLine is the burk export that copies a into game ("" while none is
// chosen): --to folder when the export screen gave it one, --to <folder>
// for a kind with no default folder (other; an archive is never exported).
export function exportLine(a: Asset, game: string, folder = ""): string {
  const line = `burk export ${game === "" ? GAME_HOLE : shellWord(game)} ${a.id}`;
  if (folder !== "") return `${line} --to ${shellWord(folder)}`;
  return a.kind === "other" ? `${line} --to ${FOLDER_HOLE}` : line;
}

// Copies is the copy buttons; leave stops what they started.
export interface Copies {
  readonly element: HTMLElement;
  leave(): void;
}

// CopyButton is one copy button: its class, its words, what it copies, and
// the glyph it shows in place of its words, which then name it.
export type CopyButton = [cls: string, text: string, value: () => string, glyph?: () => Node];

// createCopies is div.actions.copies: a framed, pressable button per one of
// buttons. a press puts its value on the clipboard, then it says copied for
// COPIED_MS, one with a glyph by its class copied alone; failed gets what went wrong when the clipboard refuses. once
// left, nothing changes and nothing is said.
export function createCopies(buttons: CopyButton[], failed: (text: string) => void): Copies {
  let left = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const make = ([cls, text, value, glyph]: CopyButton) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = `${cls} ${glyph === undefined ? "button frame pressable" : "icon-button frame"}`;
    const say = (copied: boolean) => {
      if (glyph === undefined) button.replaceChildren(copied ? "copied" : text);
      else button.setAttribute("class", copied ? `${look} copied` : look);
    };
    const face: Child = glyph === undefined ? text : glyph();
    const button = h("button", { type: "button", class: look, "aria-label": text, title: text, onclick: () => {
      const clipboard = (navigator as { clipboard?: Clipboard }).clipboard;
      if (clipboard === undefined) {
        failed(NO_CLIPBOARD);
        return;
      }
      Promise.resolve()
        .then(() => clipboard.writeText(value()))
        .then(
          () => {
            if (left) return;
            if (timer !== undefined) timers.delete(timer);
            clearTimeout(timer);
            say(true);
            timer = setTimeout(() => say(false), COPIED_MS);
            timers.add(timer);
          },
          (e: unknown) => {
            if (!left) failed(`could not copy: ${e instanceof Error ? e.message : String(e)}`);
          },
        );
    } }, face);
    return button;
  };
  const element = h("div", { class: "actions copies" }, ...buttons.map(make));
  return {
    element,
    leave(): void {
      left = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
    },
  };
}
