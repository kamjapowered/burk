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

tracked in `docs/issues/0001`–`0004` and `0006`–`0011` (`0005` parked as h3 until `m19`–`m26` are tried in `m15`).

### m19: embedded file metadata (`issues/0001`)

done: `milestones/m19.1.md` (audio metadata), `milestones/m19.2.md` (3d metadata).

### m20: 3d & animation previews + thumbnails (`issues/0003`)

done: `milestones/m20.1.md` (browser 3d & animation viewer), `milestones/m20.2.md` (cached 3d thumbnails), `decisions/0031`, `decisions/0032`.

### m21: audition shortlists (`issues/0002`)

done: `milestones/m21.1.md` (shortlists backend + cli), `milestones/m21.2.md` (audition screen in `burk serve`).

### m22: inventory ui cohesion (`issues/0006`, `issues/0007`, `issues/0008`)

done: `milestones/m22.1.md` (figma `m22 · inventory` dark + light frames, `decisions/0033`, `docs/design.md`).

#### m22.2: shell, assets inspector & packs view (`issues/0007`, `issues/0008`)
- [x] immovable 3-zone layout in `burk serve`: `64 px` toolbar, `1032 × 746` inventory (with `42 px` tabs above), and `336 × 746` sidebar aligned to the exact same top and bottom (excluding tabs)
- [x] static toolbar: `[jar] burk` logo, centered `520 px` search bar (`magnifier` 1-bit SVG, removable active tag/pack filter tokens, `all` | `this view` scope toggle, no `"find"` text, no `[/]` keycap), and four uniform `36 × 36` 1-bit pixel icon slots (`assets`, `packs`, `bag` with capped `99+` corner badge, `settings`)
- [x] click-only ui: `keys` legend panel and keycap badges removed from all views
- [x] `assets` standardized 4-zone sidebar: pure `300 × 240` preview (checkerboard image, seekable pixel waveform for audio, font specimen, 3D orbit viewport, `.ext` for other), fixed `32 px` preview toolbar (`[expand]`, `[play]`, `[loop]`, sample input, clip selector), zero-middot identity/uniform marks/tags, and pinned `put in bag` + `[copy]`
- [x] clicking `[expand]` opens the full-size viewer inside the `inventory` frame (dropping the duplicated small preview from the sidebar and showing the full relative path), and `×` collapses back to the grid at the same scroll and selection
- [x] `packs` view (`/packs`): `all`, `unconfirmed`, `unreadable` tabs; single-line pack rows with `40 × 40` content-aware thumbnails, unboxed count/size, single licence/status mark (real error line only on unreadable packs); sidebar with 4-slot sample preview, tags, compact licence confirmation, and `open pack` (plus double-click on row) opening `assets` with a `[pack ×]` search token
- [x] `just check` green, `just untouched <sha>` clean, `just real` green

#### m22.3: unified bag — selected & to review (`issues/0006`)
- [ ] `bag` toolbar slot opens unified bag view with `selected` and `to review` tabs (retiring the separate bolted-on `/shortlists` chrome)
- [ ] `selected` tab: export rows (`40 × 40` thumb, name, destination path, `new` / `in game` / `conflict` mark, `×` remove) and sidebar (`game` select + path, `folder` input, plan counts with zero middots, pinned `export` + `empty bag`)
- [ ] `to review` tab: open agent shortlists rendered as grouped section headings (shortlist name + optional note + `128 px` slots, rejected items dimmed, no dropdown), paired with the standardized 4-zone asset sidebar (`pick` / `reject` in zone 4; `pick` adds to `selected` and records the shortlist decision)
- [ ] zero middots (`·`) and zero filler labels across `selected` and `to review`
- [ ] `just check` green, `just untouched <sha>` clean, `just real` green

#### m22.4: settings view
- [ ] `settings` gear slot opens `/settings` (no tabs) with `asset roots` (list + remove + add), `games folder`, `theme` (`system` | `dark` | `light` persisted and applied immediately), and `save` writing `~/.config/burk/config.json`
- [ ] sidebar holds `cache` actions: `rebuild index` (forces full re-scan) and `clear thumbnails` (clears cached thumbnails in `~/.cache/burk/`)
- [ ] `just check` green, `just untouched <sha>` clean, `just real` green

### m23: asset categories (`issues/0009`)
slices (promises written when `m23` starts):
- `m23.1`: `(proposed)` decision settling the category model (derived from paths/metadata, built on `tags.json`, or dedicated facet), then index + cli filter support
- `m23.2`: category browsing and filtering in `burk serve`

### m24: strip audio silence (`issues/0010`)
slices (promises written when `m24` starts):
- `m24.1`: leading/trailing silence trimming in backend + cli (`burk export` / audio stream)
- `m24.2`: silence-strip toggle in `burk serve` preview and export

### m25: animation mannequin player (`issues/0011`)
slices (promises written when `m25` starts):
- `m25.1`: default mannequin ("x-bot") in `viewer3d.js` so animation-only `.fbx` and `.glb` clips play visibly

### m26: pack update diff & pack key rename (`issues/0004`)
slices (promises written when `m26` starts):
- `m26.1`: `burk diff <old-pack> <new-pack>` (`--json` too) and `burk pack-rename <old-key> <new-key>` (migrates `licences.json`, `tags.json`, `shortlists.json` under locks)

## horizon h3 — parked

- `0005`: optional offline semantic content search (external sidecar) — revisit after `m19`–`m26` are used in `m15`

---

## backlog

only when a game asks for it: see `product.md`.

- `burk mcp` (stdio or Streamable HTTP MCP server from `issues/0002`): deferred until a remote asset server or non-shell agent needs it; the CLI already serves local shell agents.
