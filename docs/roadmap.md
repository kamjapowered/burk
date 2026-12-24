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

## phase d — foundation (`m18`)

agreed owner decisions (2026-12-24):
- `decisions/0026` to `0030`: stack, paths, `package.json`, broken zips, desktop first
- track `docs/`, `AGENTS.md`, and `CLAUDE.md` in git
- starting budgets: 8 s cold full index in `just real`, 60 s for `just e2e` (chromium full + firefox core flows)

`m18.1` and `m18.2` are done: `milestones/m18.1.md`, `milestones/m18.2.md`.

### m18.3 — dependable index (frozen)
- [ ] empty, truncated, or corrupt zips (including nested zips inside a valid outer zip) never abort `Index.Run` (`decisions/0029`): healthy packs remain indexed and searchable, unreadable packs are recorded in the index with 0 assets, their size+mtime, and an error reason, a warning is printed to stderr, and `burk index` / refreshing commands exit 0
- [ ] an unchanged unreadable zip is not retried on subsequent refreshes; when the file changes (size or mtime), it is retried and indexed normally once fixed (or removed when deleted)
- [ ] unreadable packs are surfaced in CLI output (`burk packs` text and `--json`) and in the browser UI (HTTP pack API + pack/packs view) without breaking search or previews of healthy packs
- [ ] index cache files are isolated per canonical sorted root set (e.g. `~/.cache/burk/index-<hash>.db`), so running `burk ... --root /other` does not wipe or force a rebuild of the configured collection's index
- [ ] `just real` runs isolated in a temp cache (never touching `~/.cache/burk`), succeeds on `~/piwa/kamjapowered/assets` (including with an unreadable zip present), and enforces the 8 s cold full-index budget and updated pack/asset floors
- [ ] `just check`, `just real`, and `just untouched <tester-sha>` are green

### m18.4 — guarded toolchain (outline)
- `package.json` + `bun.lock`; shared e2e browser per test file; Firefox core-flows check; repo-wide `arch_test.go`; stronger `contract_test.go`

## horizon h2 — burk as a daily asset tool

tracked in `docs/issues/0001`–`0005` (details deferred until `m18` closes):
- `0001`: embedded per-file metadata in `index.db` + fts5
- `0002`: first-class audition shortlists and stdio mcp server
- `0003`: glb + fbx + animation previews and cached thumbnails (absorbs old `m16`/`m17`)
- `0004`: pack update diff and pack key rename
- `0005`: optional offline semantic content search (external sidecar)

---

## backlog

only when a game asks for it: see `product.md`.
