# roadmap

the open plan. a finished milestone moves to `history/milestones.md` when it is
done; a decision worth keeping becomes a file in `decisions/`.

**where we are (2026-11-10):** phases a and b are done (m0–m7.4, in
`history/milestones.md`); phase c is built through m14 and the owner's pilot (m15)
is paused for a ui rebuild. m15.1 (the design, in figma) is done and agreed
(`decisions/0013`). m15.2–m15.14 are built (2026-11-10): the rebuild and the
flow. next: the owner's pilot resumes (m15). `decisions/0001`–`0018` are
agreed, `0019`–`0025` agreed, delegated;
`0009`'s amendment (browser steps through `bun run`) is still proposed.

## conventions

built by agents, as `engineering/process.md` says: per milestone a tester writes
the acceptance tests and commits them, a builder makes them pass without touching
them and commits, a reviewer checks both. **each `[ ]` below is a promise a test
can check**: the tester covers every one, the builder ticks it.

one milestone = one feature = two commits (`mN: tests — <title>`, `mN: <title>`).
**backend first**: a feature works from the terminal (`burk …`) before it gets a
screen, which is also how the agents get it. a file exists only from the milestone
that needs it: `new:` lists the files it creates, `touch:` the ones it grows. scope
is v1 (`product/brief.md`); anything else goes to the backlog, never into a
milestone.

tests: domain rules as table tests on `fstest.MapFS`; adapters on zips and media
built by `testkit/` (never a file from a real pack); the store on a temp db;
handlers with `httptest`; cli output as golden files; ts with `bun test`; screens
with playwright (`decisions/0009`).

every milestone ends the same way:
- [ ] every promise covered by a test from the tester's commit
- [ ] `just check` green, `just untouched <sha>` clean
- [ ] tried on the real collection (`just real`, or the command), read only
- [ ] `README.md` updated: commands, flags, just recipes
- [ ] the reviewer has no findings left
- [ ] this entry says what was built, decided and deferred

---

## phase a — the index

done 2026-11-09, m0–m4, archived in `history/milestones.md`. the owner's review
added m4.1 and m4.2, also done and archived.

## phase b — the agents' cli

done 2026-11-09, m5–m7, archived in `history/milestones.md`. the owner's review
added m7.1–m7.4 (game by path, nested `--pack`, cp437, tags), also done
and archived.

## phase c — the visualizer

stop at the end: the owner uses it for a real game (m15).

m8–m14 (the ts pipeline, serve, the grid, thumbnails, the asset page, the pack
page, the export tray) are done, archived in `history/milestones.md`.

### m15 — pilot
- [ ] the owner uses burk for a real game's assets
- [ ] findings written here as new milestones, nothing fixed in passing

first finding (2026-11-09): the ui needs a lot of improvement, shaped in figma
(`decisions/0012`). the pilot carries on after m15.7.

m15.1–m15.14 (the ui rebuild and the flow) are done, archived in
`history/milestones.md`.

## phase d — foundation (`m18`)

agreed owner decisions (2026-12-24):
- track `docs/`, `AGENTS.md`, and `CLAUDE.md` in git
- use `~/.config/burk` and `~/.cache/burk` on macOS (honouring `XDG_CONFIG_HOME` / `XDG_CACHE_HOME`)
- allow a minimal locked `package.json` + `bun.lock` (with `node_modules` gitignored) for dev tools now and `three` in `0003`; keep vanilla TS + plain CSS + embedded `app.js`
- report and skip broken zips with a stderr warning, exit code 0, retried only when the file changes
- starting budgets: 8 s cold full index in `just real`, 60 s for `just e2e` (Chromium full + Firefox core flows)
- desktop-first exception to `webapps/0005_design.md`'s phone-viewport requirements

### m18.1 — green on this Mac (frozen)
- [x] `docs/`, `AGENTS.md`, and `CLAUDE.md` are tracked in git, and the `kamja` -> `kamjapowered` path edits are committed
- [x] `cmd/paths.go` resolves config to `$XDG_CONFIG_HOME/burk` (default `~/.config/burk`) and cache to `$XDG_CACHE_HOME/burk` (default `~/.cache/burk`) on every OS, tested with XDG both set and unset
- [x] `just e2e` and `e2e/harness.ts` locate Playwright's Chromium headless shell on macOS (`~/Library/Caches/ms-playwright`, `chrome-headless-shell-mac-*`) and Linux (`~/.cache/ms-playwright`, `chrome-headless-shell-linux64`), as well as explicit `BURK_CHROME`
- [x] macOS modifier keybindings in `e2e/` pass (e.g. `ControlOrMeta` instead of Linux-only `Control`)
- [x] `view/ui/static/app.js` is rebuilt with the pinned bun (`1.5.0`) so `just js-check` passes
- [x] `just check` (`lint`, `ts`, `js-check`, `js-test`, `test`, `e2e`) is 100% green on macOS

built: `cmd/paths.go` resolves its own XDG folders; `just e2e` and `e2e/harness.ts`
find the shell on both OSes; `app.js` rebuilt. `just check` green (234 e2e, 150 s,
over the 60 s budget: `m18.4`). no old macOS config existed to move.
deferred: `just real` fails on a corrupt zip in the collection (`m18.3`).

### m18.2 — docs a fresh agent can trust (frozen)
- [ ] `AGENTS.md` (<= 150 lines) links applicable `~/piwa/hall/laws/*` by absolute path and has no `~/piwa/kamja/` paths
- [ ] `docs/status.md` (<= 100 lines) exists as the session entry point (current state, active slice, open issues `0001`–`0005` by number)
- [ ] docs follow `~/piwa/hall/laws/repos/0001_layout.md`: `docs/product.md`, `docs/architecture.md`, `docs/data.md`, `docs/design.md`, `docs/process.md`, `docs/audits/index-performance.md`, and frozen per-milestone files in `docs/milestones/<id>.md`
- [ ] old layout files are removed: `docs/README.md`, `docs/product/brief.md`, `docs/engineering/`, `docs/history/milestones.md`, `docs/design/ui.md`, and expired decisions `0008` & `0014`; stale `docs/design/ui.md` comments in code/tests are updated to `docs/design.md`
- [ ] agreed `m18` decisions are recorded in `docs/decisions/` (Go+vanilla TS deviation, macOS XDG paths, locked `package.json`, broken-zip policy, desktop-first exception)
- [ ] `just docs-check` is wired into `just check` and verifies law layout, line limits (`AGENTS.md` <= 150, `docs/status.md` <= 100), no dead doc links, and no `~/piwa/kamja/` in active docs/README/`AGENTS.md`
- [ ] `just check` is green and `just untouched <tester-sha>` is clean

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

only when a game asks for it (`product/brief.md`): sprite sheet slicing, tags,
duplicate detection (crc32 + size is already in the index). never: previews for
`.uasset`, `.blend`, `.flp`; opening `.rar`, `.7z`, `.unitypackage`.
