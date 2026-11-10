// grid_mouse.ts: what a slot of the grid does with the mouse
// (decisions/0020): a plain click selects it, the link not followed; a
// plain double click selects and opens it; a click with a modifier, or
// another button, is the browser's: ctrl or cmd (and middle, an auxclick)
// opens the link in a new tab.

// modified says a click or double click is the browser's: a modifier
// held, or a button other than the primary.
export function modified(e: MouseEvent): boolean {
  return e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button > 0;
}

// listenTile makes the slot el, at index, select on a plain click and
// open on a plain double click.
export function listenTile(el: HTMLElement, index: number, select: (index: number) => void, open: (index: number) => void): void {
  el.addEventListener("click", (e) => {
    if (modified(e as MouseEvent)) return;
    e.preventDefault();
    select(index);
  });
  el.addEventListener("dblclick", (e) => {
    if (modified(e as MouseEvent)) return;
    select(index);
    open(index);
  });
}
