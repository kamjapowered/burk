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

`m19.1` (audio metadata) is done: `milestones/m19.1.md`.

#### m19.2: 3d metadata
- [x] `adapter/probe` extracts embedded metadata from `.glb` (json chunk only, skipping the binary chunk) and `.fbx` (binary 32-bit/64-bit and ascii): `clips` (comma-space separated unique animation clip names), `rig` (detected rig prefix such as `mixamorig_`, `CC_Base_`, `Bip01_`, `ValveBiped_`, `DEF-`), `meshes` and `bones` counts, and longest animation clip `Duration` (`model.Meta.Duration`), tolerating missing optional fields or malformed trailing data without panicking or failing the index
- [x] `domain/service` probes `.glb` and `.fbx` during indexing (without counting `.obj` as unprobed), and `adapter/store` bumps `store.Version` so existing caches rebuild and index 3d metadata (`clips`, `rig`, etc.) in `assets_fts` so `burk search` finds `.glb`/`.fbx` assets by animation or rig terms
- [x] `burk info <id>` shows extracted 3d metadata (`meta.bones`, `meta.clips`, `meta.meshes`, `meta.rig` and `duration`) in both plain text and `--json` (omitted when empty)
- [x] `just check` and `just real` are green (cold full index still within the 8 s budget)

built: `adapter/probe` reads glb and fbx (`glb.go`, `fbx.go`, `fbxbinary.go`, `fbxascii.go`, `modeltags.go`), stdlib only. index version 11.

on the real collection (2026-12-24): cold full index 5.2 s alone, 7.4 s in `just real`. metadata on 8,041 of 8,041 `.fbx` and 6,916 of 7,238 `.glb`; the other 322 are macos `__MACOSX/._*` forks, counted as unprobed. clips on 1,027 `.fbx` and 163 `.glb`; a rig on 755 `.fbx` and no `.glb`.

decided:
- `mixamorig:`, mixamo's own spelling, is reported as `mixamorig_`.
- an fbx is read to the end of its `Objects`; a glb to the end of its json chunk.
- bones are a glb's skin joints and an fbx's `LimbNode` or `Limb` models; the rig comes from their names only.

deferred: clips of fbx 6 `Takes` (no sampled file was fbx 6).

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
