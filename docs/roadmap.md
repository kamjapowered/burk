# roadmap

the open plan. a finished milestone moves to `milestones/<id>.md`; a decision worth keeping becomes a file in `decisions/`.

## conventions

built by agents, as `process.md` says. each `[ ]` below is a promise a test can check: the tester covers every one, the builder ticks it.

every milestone ends the same way:
- [ ] every promise covered by a test from the tester's commit
- [ ] `just check` green, `just untouched <sha>` clean
- [ ] tried on the real collection (`just real`, or the command), read only
- [ ] `README.md` updated: commands, flags, just recipes
- [ ] the reviewer has no findings left
- [ ] this entry says what was built, decided and deferred

## m15: pilot
- [ ] the owner uses burk for a real game's assets
- [ ] findings written here as new milestones, nothing fixed in passing

## horizon h2 — burk as a daily asset tool

tracked in `docs/issues/0001`–`0004` (`0005` parked as h3 until `m19`–`m22` are tried in `m15`).

### m19: embedded file metadata (`issues/0001`)

#### m19.1: audio metadata
- [x] `adapter/probe` extracts embedded text metadata (`model.Meta.Metadata`, canonical lowercase keys: `title`, `artist`, `description`, `category`, `subcategory`, `genre`, `comment`, `keywords`, `notes`) from wav (`LIST/INFO`, `bext` description, `iXML` category/subcategory/notes), mp3 (id3v2/id3v1 title/artist/genre/comment), and ogg/flac (vorbis comments), tolerating corrupt or missing chunks without failing the probe or index
- [x] `adapter/store` bumps `store.Version`, stores `metadata` (json text, `''` when empty) on `assets`, and indexes metadata values in `assets_fts` (`metadata` column) so `burk search` finds audio assets by embedded description/category/comment even when the filename is generic
- [x] `burk info <id>` prints extracted metadata as `meta.<key>  <value>` (sorted by key) in plain text and as `"metadata": {...}` in `--json`, omitting both when empty (existing golden files unchanged)
- [x] `just check` and `just real` are green (cold full index still within the 8 s budget)

built: the wav, mp3, ogg and flac tag reading, a `metadata` column in `assets` and `assets_fts` (`store.Version` 10) and `meta.<key>` in `burk info`. on the real collection 4,094 assets hold metadata, none with a category, subcategory, keywords or notes (2026-12-24).

decided: what sits at a file's end (wav chunks after `data`, id3v1) is read only from a reader that seeks, so not from a zip entry, which would have to be read whole: a trade-off for the 8 s cold index budget.

deferred: compressed, encrypted and data-length-prefixed id3 frames; `metadata` in `/api/assets/{id}`.

#### m19.2: 3d metadata
- [ ] `adapter/probe` extracts embedded metadata from `.glb` (json chunk) and `.fbx` (binary and ascii): animation clip names, animation duration, rig prefix (`mixamorig_`, `CC_Base_`, etc. when present), and mesh/bone counts, tolerating corrupt or partial files without failing the index
- [ ] `index.db` stores 3d metadata (schema version bumped) and indexes clip names and rig info in `assets_fts` so `burk search` finds `.glb`/`.fbx` assets by animation or rig terms
- [ ] `burk info <id>` shows extracted 3d metadata in both plain text and `--json` (omitted when empty)
- [ ] `just check` and `just real` are green (cold full index still within the 8 s budget)

### m20: 3d & animation previews + thumbnails (`issues/0003`)
slices (promises written when `m20` starts, with decisions on three.js bundling and offline thumbnail rendering):
- `m20.1`: browser 3d & animation viewer (`.glb` + `.fbx` via three.js `GLTFLoader` + `FBXLoader`, `AnimationMixer` controls: space play/pause, clip selector, timeline scrubber)
- `m20.2`: cached 3d thumbnails for `.glb` and `.fbx` meshes and animation clips

### m21: audition shortlists & mcp (`issues/0002`)
slices (promises written when `m21` starts):
- `m21.1`: persistent `shortlists.json` (keyed by locators) + `burk shortlist create|list|show|decide|close`
- `m21.2`: audition screen in `burk serve` (agent note, previews for image/audio/font/3d, single-key pick/reject, send picks to bag/export)
- `m21.3`: thin stdio mcp server (`burk mcp` in `view/mcp/`) exposing `search`, `info`, `shortlist_*`, `export`

### m22: pack update diff & pack key rename (`issues/0004`)
slices (promises written when `m22` starts):
- `m22.1`: `burk diff <old-pack> <new-pack>` (`--json` too) and `burk pack-rename <old-key> <new-key>` (migrates `licences.json`, `tags.json`, `shortlists.json` under locks)

## horizon h3 — parked

- `0005`: optional offline semantic content search (external sidecar) — revisit after `m19`–`m22` are used in `m15`

---

## backlog

only when a game asks for it: see `product.md`.
