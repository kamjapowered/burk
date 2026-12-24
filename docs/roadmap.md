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

done: `milestones/m20.1.md` (browser 3d & animation viewer), `milestones/m20.2.md` (cached 3d thumbnails), `decisions/0031`, `decisions/0032`.

### m21: audition shortlists (`issues/0002`)

#### m21.1: shortlists backend + cli
- [x] `domain/model`, `domain/port`, `adapter/conf` (`ShortlistFile`) persist named shortlists in `~/.config/burk/shortlists.json` (`XDG_CONFIG_HOME`) under `flock` with atomic replace, `DisallowUnknownFields`, strict name validation (`[a-z0-9][a-z0-9_-]*`), locator-only item storage, and `pending`/`picked`/`rejected` status validation
- [x] `domain/service` supports creating a shortlist from asset IDs (resolving to locators, deduplicating preserving order, rejecting unknown IDs or duplicate names), listing open or all shortlists sorted by name with status counts, showing a shortlist with resolved index metadata (and graceful handling when an asset is missing from the current index), deciding item statuses (`pick`/`reject`/`reset`, rejecting closed shortlists, unknown items, empty updates, or conflicting flags), and closing a shortlist
- [x] `burk shortlist create|list|show|decide|close` wired in `cmd/` and formatted in `view/text/` (compact plain text default and `--json` for `list` and `show`, clear errors saying what to run next), with golden/CLI tests and `domain/arch_test.go` green
- [x] `just check` green, `just untouched <sha>` clean, tried read-only on the real collection (with isolated `XDG_CONFIG_HOME`), and `README.md` updated

built: `burk shortlist` and `shortlists.json`. `just check` passes. smoke test on the real collection (210 packs, 129564 assets, temp `XDG_CONFIG_HOME` and cache): create, decide, list, show and close worked.

slices remaining:
- `m21.2`: audition screen in `burk serve` (agent note, previews for image/audio/font/3d, single-key pick/reject, send picks to bag/export)

### m22: pack update diff & pack key rename (`issues/0004`)
slices (promises written when `m22` starts):
- `m22.1`: `burk diff <old-pack> <new-pack>` (`--json` too) and `burk pack-rename <old-key> <new-key>` (migrates `licences.json`, `tags.json`, `shortlists.json` under locks)

## horizon h3 — parked

- `0005`: optional offline semantic content search (external sidecar) — revisit after `m19`–`m22` are used in `m15`

---

## backlog

only when a game asks for it: see `product.md`.

- `burk mcp` (stdio or Streamable HTTP MCP server from `issues/0002`): deferred until a remote asset server or non-shell agent needs it; the CLI already serves local shell agents.
