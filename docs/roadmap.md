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
- track `docs/`, `AGENTS.md`, and `CLAUDE.md` in git
- use `~/.config/burk` and `~/.cache/burk` on macOS (honouring `XDG_CONFIG_HOME` / `XDG_CACHE_HOME`)
- allow a minimal locked `package.json` + `bun.lock` (with `node_modules` gitignored) for dev tools now and `three` in `0003`; keep vanilla TS + plain CSS + embedded `app.js`
- report and skip broken zips with a stderr warning, exit code 0, retried only when the file changes
- starting budgets: 8 s cold full index in `just real`, 60 s for `just e2e` (Chromium full + Firefox core flows)
- desktop-first exception to `webapps/0005_design.md`'s phone-viewport requirements

`m18.1` is done: `milestones/m18.1.md`.

### m18.2 — docs a fresh agent can trust (frozen)
- [x] `AGENTS.md` (<= 150 lines) links applicable `~/piwa/hall/laws/*` by absolute path and has no `~/piwa/kamja/` paths
- [x] `docs/status.md` (<= 100 lines) exists as the session entry point (current state, active slice, open issues `0001`–`0005` by number)
- [x] docs follow `~/piwa/hall/laws/repos/0001_layout.md`: `docs/product.md`, `docs/architecture.md`, `docs/data.md`, `docs/design.md`, `docs/process.md`, `docs/audits/index-performance.md`, and frozen per-milestone files in `docs/milestones/<id>.md`
- [x] old layout files are removed: `docs/README.md`, `docs/product/brief.md`, `docs/engineering/`, `docs/history/milestones.md`, `docs/design/ui.md`, and expired decisions `0008` & `0014`; stale `docs/design/ui.md` comments in code/tests are updated to `docs/design.md`
- [x] agreed `m18` decisions are recorded in `docs/decisions/` (Go+vanilla TS deviation, macOS XDG paths, locked `package.json`, broken-zip policy, desktop-first exception)
- [x] `just docs-check` is wired into `just check` and verifies law layout, line limits (`AGENTS.md` <= 150, `docs/status.md` <= 100), no dead doc links, and no `~/piwa/kamja/` in active docs/README/`AGENTS.md`
- [x] `just check` is green and `just untouched <tester-sha>` is clean

built: docs in the law's layout, `just docs-check` in `just check`, decisions `0026`–`0030`. deferred: nothing.

### m18.3 — dependable index (outline)
- report and skip broken/empty/truncated/nested zips; isolate index db per root set; isolate and update `just real` budgets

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
