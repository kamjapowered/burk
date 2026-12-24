# 0006 — a game's manifest is `burk.json`, its table `burk.md` (2026-11-09, agreed)

**decision.** export writes `games/<name>/assets/burk.json`, the source of truth
(each file: its path in `assets/`, pack key, path inside the zip, crc32, size, the
licence file and label), and regenerates `assets/burk.md` from it: the per-file
table, as in `game-of-life/assets/LICENSE.md`. burk never writes `LICENSE.md`.

**why.** re-exporting needs a file a program reads back without guessing; a
markdown table parsed back breaks on the first hand edit. `game-of-life`'s
`LICENSE.md` is hand-written, with original assets and an attributions section
that burk does not know about: owning that file would clobber it.

**consequences.** a game exporting from burk has two burk files in `assets/`.
the game's `LICENSE.md` can link `burk.md` for the bought assets.

**revisit if** the owner wants one file: then burk owns `LICENSE.md` with a marked
section it rewrites and leaves the rest alone.
