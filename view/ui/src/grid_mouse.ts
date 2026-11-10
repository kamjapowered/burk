// grid_mouse.ts: what a slot of the grid does with the mouse
// (decisions/0020, 0025): a plain click selects it, the link not followed;
// a shift-click picks the range from the anchor to it; a plain double
// click selects and opens it. a click with ctrl, cmd or alt, or another
// button, is the browser's: ctrl or cmd (and middle, an auxclick) opens
// the link in a new tab.

// modified says a click or double click is the browser's: ctrl, cmd or
// alt held, or a button other than the primary. shift is the grid's.
export function modified(e: MouseEvent): boolean {
  return e.ctrlKey || e.metaKey || e.altKey || e.button > 0;
}

// TileMouse is what a slot's mouse does to the grid, by the slot's index.
export interface TileMouse {
  select: (index: number) => void;
  extend: (index: number) => void; // picks from the anchor to it
  open: (index: number) => void;
}

// listenTile makes the slot el, at index, select on a plain click, pick a
// range on a shift-click and open on a plain double click; a shift double
// click opens nothing, its clicks having picked.
export function listenTile(el: HTMLElement, index: number, mouse: TileMouse): void {
  el.addEventListener("mousedown", (e) => {
    const m = e as MouseEvent;
    if (!m.shiftKey || modified(m)) return;
    // the browser would extend a text selection to the pointer. a field
    // focused (find) lets go, as a plain press would make it, so the keys
    // are the grid's; a focused slot keeps it, with no ring drawn anew.
    e.preventDefault();
    const held = document.activeElement;
    if (held instanceof HTMLElement && !held.classList.contains("tile")) held.blur();
  });
  el.addEventListener("click", (e) => {
    const m = e as MouseEvent;
    if (modified(m)) return;
    e.preventDefault();
    if (m.shiftKey) mouse.extend(index);
    else mouse.select(index);
  });
  el.addEventListener("dblclick", (e) => {
    const m = e as MouseEvent;
    if (modified(m) || m.shiftKey) return;
    mouse.select(index);
    mouse.open(index);
  });
}
