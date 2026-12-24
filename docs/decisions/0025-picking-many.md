# 0025 — picking many (2026-11-10, agreed, delegated)

**decision.** shift-click and shift-arrows pick a range, x bags it, as built
in m15.14, where `design/ui.md` left a choice (`decisions/0014`). the
tester's (`grid_pick.test.ts`, `side_picked.test.ts`, `e2e/pick_many*`):

- the **anchor** is the last plain selection; the picked are the loaded
  slots from it to the selected one, in the grid's order, every one
  `.selected`. the keys (enter, space, ←/→ on the asset page) act on the
  selected, the last one moved to.
- a shift-click with nothing selected selects one; a shift double click
  opens nothing; alt stays the browser's. shift+arrow stops at the last
  loaded slot.
- a plain click or arrow, a pick by id (a bag slot) and esc collapse the
  range; esc on the pack page collapses before it goes back. a new query
  drops it; a tab switch carries the selected alone; back selects one.
- two or more picked: `section.picked` ("n picked", one x button) takes the
  chosen panel's place; the keys' x row follows. x and the button: any out,
  the missing go in at the bag's end in the grid's order; all in, all come
  out, their folders forgotten. no shift row in the legend.

the builder's:

- **a stale-cursor restart collapses the range** to the selected index,
  kept when the new hits reach it, its asset called out again.
- the picked panel is the chosen panel's frame and 198 px place
  (`decisions/0020`), so the bag never moves: the heading, facts `kinds`
  ("3 image, 1 audio") and `packs` (the one's name, else "n packs"), the
  button. on the pack page it sits atop the side, as tall as it is.
  `picked.ts` draws it for both; `bag.ts` hands it to the pack page.
- a shift press prevents its mousedown (no text selection) and blurs a
  focused field, so x after it is the grid's.
- the selection lives in `grid_pick.ts`; a change redraws the drawn slots'
  marks and calls out `chosen`, then `picked`, each only when it changed.

**why.** bagging a set of sounds or tiles one x at a time was the slow part.

**revisit** if a range past the loaded pages is wanted (a seek to the end).
