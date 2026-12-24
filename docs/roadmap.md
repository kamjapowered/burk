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

tracked in `docs/issues/0001`–`0005` (being shaped into milestones):
- `0001`: embedded per-file metadata in `index.db` + fts5
- `0002`: first-class audition shortlists and stdio mcp server
- `0003`: glb + fbx + animation previews and cached thumbnails (absorbs old `m16`/`m17`)
- `0004`: pack update diff and pack key rename
- `0005`: optional offline semantic content search (external sidecar)

---

## backlog

only when a game asks for it: see `product.md`.
