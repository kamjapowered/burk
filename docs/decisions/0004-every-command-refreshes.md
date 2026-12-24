# 0004 — every command refreshes the index first (2026-11-09, agreed)

**decision.** each command (`search`, `info`, `packs`, `export`, `serve`) starts
with a stat pass over the roots and re-indexes only the zips and loose files whose
size or mtime changed. `burk index` is the same pass, verbose, with `--full` to
rebuild.

**why.** an agent should never get an answer from a stale index, nor have to know
when to re-index. the stat pass touches a few hundred paths, so it costs
milliseconds; a cold first run is about a second.

**consequences.** a command can write to the db, so the store runs in wal with a
busy timeout: a `search` while `serve` is refreshing waits, it does not fail.
the first command after adding a large pack is slower, and says what it indexed
on stderr.

**revisit if** the stat pass ever shows up in a command's time (a root on a slow
disk, tens of thousands of loose files): then a `--no-refresh` flag, or refresh only
in `serve` and `index`.
