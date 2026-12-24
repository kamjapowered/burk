# 0001 embedded per-file metadata in the index

filed: 2026-12-24
status: closed (m19.1, m19.2)

## problem

many paid sfx and 3d packs have unhelpful filenames (`SFX_04.wav`, `prop_12.glb`), even when the files themselves carry rich embedded metadata (ucs categories, descriptions, tags, animation clip names, rig prefixes). right now `burk`'s probe only reads image dimensions and audio duration, so fts5 search misses all of it.

## proposal

- extend the existing media probe in `burk index` to extract embedded text metadata into `~/.cache/burk/index.db` and feed it into fts5:
  - **audio:** wav `LIST/INFO`, `bext` description, and `iXML` (ucs category/subcategory/notes); mp3 id3 (title/genre/comment); ogg/flac vorbis comments.
  - **3d / animations (once probed):** embedded animation clip names, duration, rig prefix (`mixamorig_`, `CC_Base_`), and mesh/bone counts.
- show extracted metadata in `burk info <id>` (plain text and `--json`).
- keep it purely inside the disposable cache db (bump schema version, no migrations, zero manual entry).
