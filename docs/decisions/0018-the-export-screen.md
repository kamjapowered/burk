# 0018 — the export screen (2026-11-10, agreed, delegated)

**decision.** the export screen as built in m15.7, where figma and `design/ui.md`
left a choice (`decisions/0014`). the tester's:

- the side sits inside `section.tray`, beside the main panel.
- the target is the file inside `assets/`, without the `assets/` prefix figma
  writes (`items/gem.png`), as `burk export` prints it.
- the folder beside the select is the chosen game's `<games>/<game>/assets`,
  absolute; the games folder itself while no game is chosen.
- a row's pack is its name, from `/api/packs`, not its key.
- the plan's counts (new, already there, conflict) show only while there is a
  plan: not with the bag empty, nor while no game is chosen.
- the one line, exactly: `a conflict stops the export: give that file another
  folder, or remove it.`; `choose a game`; `exported <n> files into <game>,
  listed in assets/burk.json.` (`.done`).
- export stays primary and enabled after done: the plan, all already there,
  may run again.
- `esc` goes back, or to `/` when loaded. choose a game: rows, no target or mark.
- a conflict's mark reads `conflict`; its owner (`owned by <locator>` or `not
  exported by burk`) is the row's `.owner`, after the target.

the builder's:

- `tray.ts` keeps the selection, `tray_plan.ts` the words and the request,
  `tray_row.ts` a row, `tray_page.ts` the screen; css in `static/css/export.css`,
  `screens.css` gone (and its line in `view/http/css_test.go`, now `export.css`).
- a row's slot is the bag's face (`bagFace`): 56 px, an image at a whole scale
  in 40 px on the 8 px checkerboard.
- the plan mark is 112 px, upper case by css (the text stays lowercase), its
  edge and text `--new`, `--there` or `--accent`; hidden, keeping its place, with
  no plan. the owner follows the target after ` · ` drawn by css.
- disabled export is flat (a 2 px bottom on `--tile`, `--muted` text), as figma.
- choose a game's line is `--muted`, done's `--new`, a conflict's and the
  server's refusal `--accent`. with the bag empty and no game, no line.
- the empty folder field says `its kind's`; escape falls back to `/`, not `/?q=`.

**why.** figma wins over taste. where it shows no behaviour, the smaller change.

**revisit** when the pilot (m15) exports into a real game.
