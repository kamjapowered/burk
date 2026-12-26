# 0004 pack update diff and pack key rename

filed: 2026-12-24
status: done in m26.1

## problem

when an artist updates a pack:
1. there is no quick way in `burk` to see which files were added, removed, or changed between the old zip and the new zip.
2. if the artist bumps a versioned filename (`Pack_v1.1.zip` -> `Pack_v1.2.zip`), replacing the file orphans the pack's entries in `licences.json` and `tags.json` because both are keyed by pack key.

## proposal

- `burk diff <old-pack> <new-pack>`: compare two packs (zip or folder) by internal path and `crc32`/size and print added, removed, and changed files (`--json` too).
- `burk pack-rename <old-key> <new-key>`: migrate matching entries in `licences.json` and `tags.json` (both pack-level and per-asset locators under that pack) cleanly under their locks.
