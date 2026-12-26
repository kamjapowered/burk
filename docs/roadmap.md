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

tracked in `docs/issues/0001`–`0004` and `0006`–`0018` (`0005` parked as h3 until `m19`–`m27` are tried in `m15`).

### m19: embedded file metadata (`issues/0001`)

done: `milestones/m19.1.md` (audio metadata), `milestones/m19.2.md` (3d metadata).

### m20: 3d & animation previews + thumbnails (`issues/0003`)

done: `milestones/m20.1.md` (browser 3d & animation viewer), `milestones/m20.2.md` (cached 3d thumbnails), `decisions/0031`, `decisions/0032`.

### m21: audition shortlists (`issues/0002`)

done: `milestones/m21.1.md` (shortlists backend + cli), `milestones/m21.2.md` (audition screen in `burk serve`).

### m22: inventory ui cohesion (`issues/0006`, `issues/0007`, `issues/0008`)

done: `milestones/m22.1.md` (figma `m22 · inventory` dark + light frames, `decisions/0033`, `docs/design.md`), `milestones/m22.2.md` (immovable 3-zone shell, standardized `assets` inspector + inline expand, `packs` view), `milestones/m22.3.md` (unified `bag` = `selected` + `to review`, CC0 `monogram` pixel font), `milestones/m22.4.md` (`settings` view + theme persistence + cache actions), `milestones/m22.5.md` (smooth rAF audio cursor, smaller magnifier & toolbar icon scale, bundled asset credits, bottled-comet `[jar] burk` logo).

### m23: unified tags & error toasts (`issues/0009`, `issues/0018`, `decisions/0034`)

done: `milestones/m23.1.md` (unified tags in index, cli, and api), `milestones/m23.2.md` (unified tags ui in `burk serve`, closes `issues/0009`), `milestones/m23.3.md` (unified error toasts in `burk serve`, closes `issues/0018`).

### m24: audio silence trimming & grid waveforms (`issues/0010`, `issues/0015`, `decisions/0035`)

done: `milestones/m24.1.md` (leading/trailing silence trimming in backend + cli, `decisions/0035`), `milestones/m24.2.md` (silence-strip toggle in `burk serve` preview, export, and settings, closes `issues/0010`), `milestones/m24.3.md` (render waveforms on audio grid tiles, closes `issues/0015`).

### m25: 3d viewer loading & animation mannequin (`issues/0011`, `issues/0012`)

done: `milestones/m25.1.md` (procedural mannequin for animation-only 3d clips, closes `issues/0011`), `milestones/m25.2.md` (graceful 3d viewer loading with cached thumbnail + loading indicator, closes `issues/0012`).

### m26: pack update diff & pack key rename (`issues/0004`)

done: `milestones/m26.1.md` (`burk diff` and `burk pack-rename`, closes `issues/0004`).

### m27: ui chrome & filtering polish (`issues/0013`, `issues/0014`, `issues/0016`, `issues/0017`)

done: `milestones/m27.1.md` (hide dotfiles and dot-directories in config, index/search, and `burk serve`, closes `issues/0013`), `milestones/m27.2.md` (render font grid tiles' `"Aa"` preview in each asset's own typeface, closes `issues/0014`), `milestones/m27.3.md` (custom burk-styled dropdowns across `burk serve`, including animation clip triangle click, closes `issues/0016`, `issues/0017`).

### m28: post-h2 polish (`issues/0019`–`0029`)

#### m28.1: index & audio trim fixes (`issues/0021`, `issues/0022`)
- [ ] `hide_dotfiles` defaults to `true` (including when omitted from `config.json` or when no `config.json` exists, and serialized explicitly when `false`), bumps `store.Version` to `14`, and excludes both dot-prefixed segments and `__MACOSX` directories across roots, folders, zips and nested zips
- [ ] audio silence trimming supports selectable thresholds (`-50`, `-40`, `-36`, `-30` dB, default `-40` dB) across `adapter/audio`, `config.json`/`/api/settings` (`audio_trim_db`), `burk export --trim-db`, `GET /raw/{id}?trim=1&db=N`, and `POST /api/export` (`trim_db`)
- [ ] `burk serve` provides a custom burk-styled threshold dropdown (`-50 dB`, `-40 dB`, `-36 dB`, `-30 dB`) beside `[trim]` in the audio viewer (updating audio + waveform live) and under `defaults` in `settings` (persisting `audio_trim_db`)
- [ ] verified against real samples (`door_open.wav`, `wood_small_hollow.wav`, and `__MACOSX` / `._*` entries) with `just check` and `just real` green

#### m28.2: 3d viewer fixes & `.obj` preview (`issues/0019`, `issues/0024`, `issues/0029`)
- [ ] binary `.fbx` files with longer binary footers load in `viewer3d.js` without `Unknown property type` errors
- [ ] animated `.fbx` clips whose scene only carries a degenerate/placeholder mesh or skeleton render the full animated character or procedural mannequin instead of a single triangle
- [ ] `.obj` models render in the 3D preview viewer and generate cached 3D thumbnails in the grid

#### m28.3: asset tabs, kinds & video preview (`issues/0023`, `issues/0026`, `issues/0027`)
- [ ] static 3D models and animated models / animation clips are browsable in separate `assets` tabs
- [ ] the `archive` tab is clarified or retired so top-level tabs reflect what users expect to browse (confirm exact tab set before building)
- [ ] `.mp4` videos preview in `burk serve`, and `.mp4` / project files (such as `.blend`) are categorized cleanly rather than dumped together in `other` (confirm kind/tab names in `docs/data.md` before building)

#### m28.4: ui polish & keyboard controls (`issues/0020`, `issues/0025`, `issues/0028`)
- [ ] `Space` plays/pauses the active audio or 3D animation viewer (without hijacking text inputs or buttons), and `Enter` opens the expanded viewer for the selected asset
- [ ] selecting and copying the asset name in the sidebar copies only the file name, with no pack link or extra markup
- [ ] opening `bag` without a configured games folder does not immediately fire an error toast; attempting to export without one points to `settings` rather than hand-editing `config.json`

## horizon h3 — parked

- `0005`: optional offline semantic content search (external sidecar) — revisit after `m19`–`m27` are used in `m15`

---

## backlog

only when a game asks for it: see `product.md`.

- `burk mcp` (stdio or Streamable HTTP MCP server from `issues/0002`): deferred until a remote asset server or non-shell agent needs it; the CLI already serves local shell agents.
