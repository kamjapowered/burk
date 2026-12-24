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

done: `milestones/m21.1.md` (shortlists backend + cli).

#### m21.2: audition screen in `burk serve`
- [x] `view/http` exposes `GET /api/shortlists[?all=1]`, `GET /api/shortlists/{name}`, `PUT /api/shortlists/{name}/decide`, and `POST /api/shortlists/{name}/close` obeying the loopback `Host` and `application/json` write guards, returning 404 for unknown shortlists, 409 for deciding a closed shortlist, and 400 for invalid decisions; JSON shapes in `view/http/api.go` are mirrored in `view/ui/src/api.ts` and pass `view/http/contract_test.go`
- [x] `burk serve` top bar shows a `shortlists` counter/link to `/shortlists`; `/shortlists` lists open shortlists (with a toggle for closed ones) showing name, state, counts, and note; `/shortlists/<name>` shows the agent note, ordered item list with status marks, and active item preview reusing `viewerOf` for image, audio (`space`), font, and 3d (`.glb`/`.fbx` via lazy `viewer3d.js`) with clean teardown and graceful handling of missing/unsupported assets
- [x] on `/shortlists/<name>`, single keys and buttons support `p` (pick), `r` (reject), `u` (reset to pending), `←`/`→` (step items), `space` (play/pause audio or animated 3d), `x` (toggle bag), and `esc` (back to `/shortlists`), persisting decisions via the API; "send picked to bag" adds all picked indexed items to `burk.selection`, and "close shortlist" closes it and disables further decisions; every keycap in the keys panel works by click
- [x] `just check` (including Playwright e2e tests covering list, audition, previews, keyboard pick/reject/reset, reload persistence, send picked to bag, close, and desktop dark+light screenshots in `e2e/shots/` within the 60 s budget), `just untouched f1a8f55`, and `README.md` are green/updated

### m22: pack update diff & pack key rename (`issues/0004`)
slices (promises written when `m22` starts):
- `m22.1`: `burk diff <old-pack> <new-pack>` (`--json` too) and `burk pack-rename <old-key> <new-key>` (migrates `licences.json`, `tags.json`, `shortlists.json` under locks)

## horizon h3 — parked

- `0005`: optional offline semantic content search (external sidecar) — revisit after `m19`–`m22` are used in `m15`

---

## backlog

only when a game asks for it: see `product.md`.

- `burk mcp` (stdio or Streamable HTTP MCP server from `issues/0002`): deferred until a remote asset server or non-shell agent needs it; the CLI already serves local shell agents.
