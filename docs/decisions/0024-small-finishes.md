# 0024 — small finishes (2026-11-10, agreed, delegated)

**decision.** three finishes where the entry and `design/ui.md` left a
choice (`decisions/0014`). the tester's (`e2e/title_drive.ts`,
`e2e/asset_copy_drive.ts`, `e2e/export_screen.test.ts`):

- **the title names the screen**, then ` · burk`: a search its words, else
  `tag <tag>`, else `every asset`; an asset its file's base name; a pack
  its name; `export`. the pack select and the kind never change it. it
  follows typing, and back.
- **the asset page copies for an agent**: `copy id` and `copy export` in
  the pack panel, after the facts. the export line is `burk export <game>
  <id>`, the game chosen on the export screen (`burk.game`) or the literal
  `<game>`; a kind with no folder of its own adds `--to <folder>`. the line
  runs as copied. a file not indexed has copy id alone. a button reads
  `copied` once the clipboard holds it, then its words again.
- **empty the bag** shows beside the done line only. it empties
  `burk.selection` and `burk.folders`, keeps `burk.game`, and shows the
  empty bag, export disabled.

the builder's:

- **set as the route is**, before anything loads (`title.ts`): an asset
  the grid holds selected, or a pack `/api/packs` lists, is named at once;
  else `burk` until it is read.
- a folder typed on the export screen (`burk.folders`) is the line's
  `--to`, for any kind; else `<game>` and `<folder>` stay literal holes,
  never a guess. a game or folder outside `[A-Za-z0-9._/-]` is posix
  single-quoted (`'` as `'\''`). archives have no copy export, so no
  `--to` rule of their own.
- `copied` lasts 1.5 s. a refused write goes to the error line, `could not
  copy: …`; no clipboard says `the clipboard is not available here`. once
  the page is left, its timers stop and a late refusal says nothing.
- the copy buttons are a row of their own under put in bag and open pack,
  which keep theirs.

**why.** an id or a line pasted to an agent beats one retyped; a title
names the tab among many; an emptied bag starts the next export clean.

**revisit** if agents paste the line into something other than a posix shell.
