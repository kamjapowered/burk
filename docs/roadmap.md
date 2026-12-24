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

#### m20.1: browser 3d & animation viewer
- [x] `package.json` and `bun.lock` pin `three` and `@types/three`; `just js` builds both `view/ui/static/app.js` and `view/ui/static/viewer3d.js`, `just js-check` checks both, and non-3d pages do not load `/static/viewer3d.js`
- [x] opening a `.glb` or `.fbx` asset on the asset page lazily loads `/static/viewer3d.js` and renders an interactive 3d orbit viewport (`GLTFLoader` / `FBXLoader`, `OrbitControls`, framed to bounding box, lit cleanly); corrupt or unloadable models show an error on the asset page's error line without uncaught page errors
- [x] when a `.glb` or `.fbx` contains animation clips, the asset page shows playback controls (`AnimationMixer`): play/pause button and `Space` key toggle, timeline scrubber that seeks the clip, and a clip selector when multiple clips exist; static models omit animation controls
- [x] leaving a `.glb`/`.fbx` asset page stops its animation loop and disposes its WebGL context/scene cleanly (no leaked contexts or errors when stepping between models)
- [x] `just check` (including Playwright e2e tests covering `.glb`, `.fbx`, animations, corrupt model, and leaving the page, within the 60 s budget) and `just untouched b5b9b76` are green

built: `model_viewer.ts` (app.js) loads `viewer3d.ts` + `model_load.ts` (viewer3d.js) on the asset page only.

decided: embedded textures are decoded with `createImageBitmap`, the CSP unchanged; clips start playing, framed on their first pose.

deferred: a file with bones and no mesh (animation-only `.fbx`) draws nothing.

#### m20.2: cached 3d thumbnails
promises written when `m20.2` starts (`decisions/0032`): browser-rendered offscreen WebGL thumbnails for `.glb` and `.fbx` meshes/clips, uploaded via `PUT /api/thumbs/{id}` and served from `~/.cache/burk/thumbs/<crc32>-<size>.png`.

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
