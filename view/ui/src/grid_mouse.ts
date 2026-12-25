// grid_mouse.ts: what a slot of the grid does with the mouse
// (decisions/0020): a plain click selects it, the link not followed; a
// plain double click selects and opens it. a click with ctrl, cmd or alt,
// or another button, is the browser's: ctrl or cmd (and middle, an
// auxclick) opens the link in a new tab.

// modified says a click or double click is the browser's: ctrl, cmd or
// alt held, or a button other than the primary.
export function modified(e: MouseEvent): boolean {
  return e.ctrlKey || e.metaKey || e.altKey || e.button > 0;
}

// TileMouse is what a slot's mouse does to the grid, by the slot's index.
export interface TileMouse {
  select: (index: number) => void;
  open: (index: number) => void;
}

// listenTile makes the slot el, at index, select on a plain click and open
// on a plain double click.
export function listenTile(el: HTMLElement, index: number, mouse: TileMouse): void {
  el.addEventListener("click", (e) => {
    if (modified(e as MouseEvent)) return;
    e.preventDefault();
    mouse.select(index);
  });
  el.addEventListener("dblclick", (e) => {
    if (modified(e as MouseEvent)) return;
    mouse.select(index);
    mouse.open(index);
  });
}
