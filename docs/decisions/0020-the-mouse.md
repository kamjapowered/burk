# 0020 — the mouse (2026-11-10, agreed, delegated)

**decision.** the mouse does what the keys do, as built in m15.9, where
`design/ui.md` left a choice (`decisions/0014`). the tester's:

- a slot is `a.tile[href=/a/<id>]`, the id escaped. a plain click selects
  and keeps the page; ctrl, cmd and middle click are the browser's (a new
  tab). a double click opens, on the search and the pack grid.
- every keycap of a `section.keys` is a `button[type=button]` doing its key;
  `arrows` does → (the first slot with none selected). a keycap inside a
  button (put in bag `x`) stays that button's.
- a bag slot's click selects its asset in the grid when the grid holds it,
  else shows it in `section.chosen` with no slot selected; a double click
  opens it. `button.take-out` sits in its corner, shown without hover.

the builder's:

- **a keycap presses its key**: a `keydown` dispatched on the document
  (`pressKey`), so the keyboard and the legend share one handler and cannot
  drift. the export screen's "the bag is empty · x" is a hint, not a button:
  `x` does nothing there.
- slots and keycaps are out of the tab order (`tabindex=-1`). a clicked
  slot keeps the focus, so `focusedKey` gives its enter and space to the
  page; a keycap takes none (mousedown prevented) and blurs find first.
- any modified (ctrl, cmd, alt) or non-primary click or double click on a
  slot is the browser's; shift is the grid's (`decisions/0025`).
- **the bag never moves**: the chosen panel is 198 px whatever it shows,
  one line per fact (ellipsis), and an empty `div.chosen-place` keeps that
  place while none is shown (a div: the side's sections stay figma's). so a
  bag slot's double click is a plain `dblclick`.
- the keys act on the chosen panel's asset when no slot is selected (a bag
  slot the grid lacks): enter, space, `x`.
- take out is a 24 px target over the slot's corner, a 16 px glyph square;
  a second click (a double) takes out nothing more. from the keyboard the
  focus moves to the next take out, else the bag's heading.
- a bag pick scrolls the grid to its slot; one not fetched opens by url.

**why.** the pilot found the mouse slow; one handler per key keeps it honest.

**revisit** if the mouse is felt slow again; ranges are `decisions/0025`.
