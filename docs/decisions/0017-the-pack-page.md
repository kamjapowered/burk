# 0017 — the pack page (2026-11-10, agreed, delegated)

**decision.** the pack page as built in m15.6, where figma and `design/ui.md`
left a choice (`decisions/0014`). the tester's:

- the tabs count the pack's grid, its nested packs included (`/api/search?pack=`);
  the all tab is their sum; the tab is `?kind=` in the url.
- the heading's `n assets` counts the active tab.
- about: kind, size (as `decisions/0016`), and `inside` (the packs nested at
  any depth, the files not indexed) only when it holds something.
- kept though figma lacks them: the tag mark's remove, the `add` field, the
  nested packs' links.
- the keys are arrows, enter, space, `x`, `esc`. escape goes back, or to `/`
  when the page was loaded directly.
- the best candidate starts checked; with none, `no licence file` is the only
  choice, checked. show all keeps the order, `no licence file` last.
- confirmed: the file (a link through `/raw`) and the label as facts.

the builder's:

- `pack_licence.ts` holds the licence panel, `pack.ts` the page; css in
  `static/css/pack.css`, the old pack rules gone from `screens.css`.
- "reached in the app" is a non-null `history.state`: `follow` now pushes one,
  so escape knows whether there is a page of ours to go back to.
- a tab switch pushes a history entry, as the search's tabs do: esc and the
  browser's back step back through the tabs before leaving the pack.
- a tab switch redraws only the tabs, the count and the grid (`PackPage`); the
  side stays, a picked radio and half-typed fields with it. the first search
  page is asked once, for the tabs and the grid.
- a choice's name checks its radio; the file is opened by an `open` glyph
  beside it (a new `sprites/open.svg`), as the confirmed file's link carries
  it, in `--accent`. confirm is disabled while its PUT is out.
- `inside`'s not indexed is the pack's own `archive` count, not its nested ones'.
- the nested links scroll in a 132 px box: kenney holds 62. a radio is
  figma's 14 px box in css; its focus rings the label (the clip-path cuts it).

**why.** figma wins over taste. where it shows no behaviour, the smaller change.

**revisit** when the export screen (m15.7) reuses the form's radios or fields.
