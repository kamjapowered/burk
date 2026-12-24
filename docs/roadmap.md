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

done: `milestones/m19.1.md` (audio metadata), `milestones/m19.2.md` (3d metadata).

### m20: 3d & animation previews + thumbnails (`issues/0003`)

agreed decisions: `decisions/0031` (three.js lazy static bundle `viewer3d.js`), `decisions/0032` (browser-rendered 3d thumbnails cached on disk via `PUT /api/thumbs/{id}`).

`m20.1` (browser 3d & animation viewer) is done: `milestones/m20.1.md`.

#### m20.2: cached 3d thumbnails
- [x] `domain/service` and `adapter/thumb` support reading and saving cached PNG thumbnails for `.glb` and `.fbx` assets under `~/.cache/burk/thumbs/<crc32>-<size>.png`, validating PNG magic/decodability and bounding upload size (<= 2 MiB)
- [x] `GET /thumb/{id}` serves the cached PNG for `.glb`/`.fbx` when present (404 when uncached), and `PUT /api/thumbs/{id}` accepts and persists a valid PNG for `.glb`/`.fbx` (obeying the server's write guard, rejecting non-3d assets, invalid PNGs, and oversized bodies)
- [x] in `burk serve`, `.glb` and `.fbx` grid tiles show `/thumb/{id}` when cached without loading `/static/viewer3d.js`; when uncached, visible tiles render a framed 3/4 PNG via `viewer3d.js` (bounded queue, reusing one offscreen WebGL context, posing animated models cleanly), upload it via `PUT /api/thumbs/{id}`, and swap in the thumbnail; corrupt models stay on their extension tile without uncaught errors
- [x] `just check` (including Playwright e2e tests proving first-visit render+upload, second-visit cached serve without loading `viewer3d.js`, corrupt model fallback, and bounded WebGL context usage, within the 60 s budget) and `just untouched <tester-sha>` are green

built: `PUT /api/thumbs/{id}` and `/thumb` for `.glb`/`.fbx` (`port.KeptThumbs`, `adapter/thumb/kept.go`); `thumb_queue.ts` draws two at a time through `viewer3d.js`'s `snapshot`, 256×256, on one webgl context. `just check`: 260 e2e pass in 36.62 s (2026-12-24). `just real`: searches and thumbs within budget, full index 8.5 to 8.7 s over its 8 s, as was the tester's commit on the same machine (8.3 and 8.7 s).

decided: an uploaded png is decoded whole before it is kept; a model with no mesh, line or point gives no thumbnail and keeps its extension.

deferred: a model that fails to render is tried again after a reload; a loose model's crc32 is computed from its bytes on a `/thumb` request only while the index holds none for it.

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
