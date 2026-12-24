# burk

a local tool to explore every asset pack i own and export assets into a game. go, sqlite (fts5) and typescript in one binary: `burk serve` for me in the browser, `burk search`, `info` and `export` for agents in the terminal.

start at `docs/status.md`.

## rules

- local only. most packs are paid and their licences forbid redistribution: never copy assets, thumbnails or the index into this repo.
- the packs are in `~/piwa/kamjapowered/assets`. read them, never modify them.
- test fixtures are built by the tests. never a file from a real pack, however small.
- scope is in `docs/product.md`. nothing joins it unless a game needs it.
- the stack is settled (`docs/decisions/0026-go-and-vanilla-typescript.md`). do not reopen it without a measured reason.
- vibecoded: you write the code, i direct and read it.
- backend first: a feature works from the terminal before it gets a screen. the cli is a real interface, not a debug tool.
- commit, never push, with no co-author trailer or "generated with" line.
- a new decision is marked `(proposed)` and stops the work until i agree.
- no memories. `docs/` is the only source of truth.

## check a change

- `just check` is the gate. `just docs-check` checks the docs alone.
- build with `GOWORK=off` (the justfile exports it): the parent `go.work` does not list burk.
- after touching `view/ui/src`, run `just js`: `app.js` is committed.
- `just real` when indexing, search or serving changed.

## traps

- layers: `view/` and `adapter/` point at `domain/`, `cmd/` wires them. `domain/arch_test.go` enforces it.
- the index is a cache: no migrations. change `schema.sql` and bump the version.
- json shapes are in `view/http/api.go`, mirrored by hand in `view/ui/src/api.ts`.
- ids are locator hashes. manifests store locators, never ids.

## where things are

- `docs/status.md`: current state and what is next.
- `docs/product.md`: purpose and scope.
- `docs/architecture.md`: layers, dependencies, cli, serving, tests.
- `docs/data.md`: files, packs, ids, index, search, export, licences.
- `docs/design.md`: the screens and their rules.
- `docs/process.md`: how milestones get built. read it before "build mN".
- `docs/roadmap.md`: the open plan. `docs/milestones/`: finished ones, frozen.
- `docs/decisions/`: read the relevant one before "fixing" something that looks wrong.
- `docs/issues/`: what i want improved.
- `docs/audits/`: dated studies.

## laws

- [layout](/Users/vistor/piwa/hall/laws/repos/0001_layout.md)
- [docs](/Users/vistor/piwa/hall/laws/repos/0002_docs.md)
- [issues](/Users/vistor/piwa/hall/laws/repos/0003_issues.md)
- [copy](/Users/vistor/piwa/hall/laws/repos/0004_copy.md), for `README.md`
- [multi-agent](/Users/vistor/piwa/hall/laws/multi-agent/0000_index.md)
- [contracts and briefs](/Users/vistor/piwa/hall/laws/multi-agent/0005_contracts-and-briefs.md)
- [token budget](/Users/vistor/piwa/hall/laws/multi-agent/0007_token-budget.md)
- [ui, figma, playwright](/Users/vistor/piwa/hall/laws/multi-agent/0008_ui-figma-playwright.md)
- [stack](/Users/vistor/piwa/hall/laws/webapps/0001_stack.md), with the deviation in `docs/decisions/0026`
- [verification](/Users/vistor/piwa/hall/laws/webapps/0003_verification.md)
- [design](/Users/vistor/piwa/hall/laws/webapps/0005_design.md), with the exception in `docs/decisions/0030`
