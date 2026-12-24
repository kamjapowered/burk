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

`m18.1` to `m18.3` are done: `milestones/m18.1.md`, `milestones/m18.2.md`, `milestones/m18.3.md`.

### m18.4 — guarded toolchain (frozen)
- [ ] minimal locked `package.json` and `bun.lock` pin `typescript` and `playwright-core` (`node_modules/` in `.gitignore`); `just ts` and `e2e/` use the locked local packages instead of repeated `bunx <pkg>@<ver>` pins (`decisions/0028`), while `GOWORK=off go build .` still produces a standalone binary serving embedded `view/ui/static/app.js` without Bun or network access
- [ ] `e2e/` shares one browser instance per test file so `just e2e` finishes within the 60 s budget
- [ ] one Firefox e2e file covers the core flows (search and grid keys, open asset, audio play and seek, font rendering, bag to export) with macOS and Linux Playwright Firefox lookup (plus `BURK_FIREFOX` override)
- [ ] `domain/arch_test.go` enforces `decisions/0001` repo-wide (`view/` never imports `adapter/`, `adapter/` never imports `view/` or `cmd/`, one home per external dependency), proven by unit tests on planted violations
- [ ] `view/http/contract_test.go` checks types, optionality (`omitempty` <-> `?`), and bidirectional parity between `view/http/api.go` and `view/ui/src/api.ts`, proven by unit tests on planted mismatches
- [ ] `just check` (within the 60 s e2e budget), `just real`, and `just untouched <tester-sha>` are green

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
