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

#### m26.1: `burk diff` and `burk pack-rename` (`issues/0004`)

- [x] `burk diff <old-pack> <new-pack>` compares two packs by internal path, size, and `crc32` (including nested zips as `<inner.zip>!/<path>`), accepting either existing `.zip`/folder filesystem paths (read-only, no indexing required) or indexed pack keys/unique names, and prints added (`+`), removed (`-`), and changed (`~`) files sorted by path (or `no changes` when identical)
- [x] `burk diff --json` outputs `{ old, new, added, removed, changed, unchanged }` with deterministic path ordering, and golden tests in `view/text/` cover both plain text and `--json` output
- [x] `burk pack-rename <old-key> <new-key>` migrates matching entries in `licences.json` (exact key + `<old-key>!/...`), `tags.json` (exact key + `<old-key>!/...` nested packs and asset locators), and `shortlists.json` (item locators with prefix `<old-key>!/`) under each file's `Update` lock without touching any pack files on disk
- [x] `burk pack-rename` rejects empty or identical keys, refuses to overwrite when any target `<new-key>` or `<new-key>!/...` already exists in `licences.json` or `tags.json` (leaving all three files untouched on conflict), and supports `--dry-run` and `--json`
- [x] `domain/arch_test.go` stays green (pure diff/rename logic in `domain/`, filesystem/zip reading in `adapter/packfs/`, formatting in `view/text/`, wiring in `cmd/`); `docs/architecture.md`, `README.md`, and `issues/0004` updated
- [ ] `just untouched <tester-sha>` clean, `just check` green, `just real` green, and independent reviewer has no findings left

### m27: ui chrome & filtering polish (`issues/0013`, `issues/0014`, `issues/0016`, `issues/0017`)
slices (promises written when `m27` starts):
- `m27.1`: settings option to hide dotfiles and dot-directories in config, index/search, and `burk serve` (`issues/0013`)
- `m27.2`: render font grid tiles' `"Aa"` preview in each asset's own typeface (`issues/0014`)
- `m27.3`: custom burk-styled dropdowns across `burk serve`, including clicking the triangle on the animation clip dropdown (`issues/0016`, `issues/0017`)

## horizon h3 — parked

- `0005`: optional offline semantic content search (external sidecar) — revisit after `m19`–`m27` are used in `m15`

---

## backlog

only when a game asks for it: see `product.md`.

- `burk mcp` (stdio or Streamable HTTP MCP server from `issues/0002`): deferred until a remote asset server or non-shell agent needs it; the CLI already serves local shell agents.
