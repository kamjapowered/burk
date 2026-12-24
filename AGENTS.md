# burk

a local tool to explore every asset pack i own and export assets into a game.
go + sqlite (fts5) + typescript, one binary: `burk serve` for me in the browser,
`burk search` / `info` / `export` for agents in the terminal.

this file holds only what the code cannot tell you. everything else is in `docs/`.

- read `docs/product/brief.md` first. it is the whole design: purpose, v1 / v2
  scope, the settled stack, and the spike results that shaped it
- vibecoded. you write the code, i direct and read it. the stack is settled
  (go, sqlite + fts5 via `modernc.org/sqlite`, typescript bundled by `bun build`,
  no framework, no `node_modules`). do not reopen it without a measured reason
- scope is v1. nothing joins it unless a game needs it. scope creep is the
  named risk
- build with `GOWORK=off`. the parent `~/piwa/kamja/go.work` does not list burk
- local only. most packs are paid and their licences forbid redistribution:
  never copy assets, thumbnails or the index into this repo
- the packs live in `~/piwa/kamja/assets` today. read them, never modify them
- kamja context, only if needed: `~/piwa/kamja/docs/manifesto.md`. docs follow
  `~/piwa/kamja/docs/stylebook.md`

## where things are

- `docs/roadmap.md`: the open plan. start here after the brief. work happens in
  numbered milestones; finished ones move to `docs/history/milestones.md`.
- `docs/engineering/process.md`: how milestones get built: tester, builder,
  reviewer, when to stop.
- `docs/engineering/technical-design.md`: the layers, the packages, the data, the
  cli, serving, export.
- `docs/design/ui.md`: the screens and their rules.
- `docs/decisions/`: decisions already weighed. read the relevant one before
  "fixing" something that looks wrong.

## how we work

- built by agents, as `docs/engineering/process.md` says. "build mN" or "build
  phase x" makes you the orchestrator: per milestone a tester, a builder and a
  reviewer, each a fresh subagent. read process.md before starting, and stop where
  it says to stop.
- commit, never push (`decisions/0010`). two commits per milestone:
  `mN: tests — <title>`, then `mN: <title>`. no `Co-Authored-By` trailer, no
  "generated with" line: i am the only author.
- a builder never edits the tester's tests. a test that looks wrong is reported,
  not fixed. `just untouched <sha>` checks it.
- no auto-memory. don't write memories. `docs/` is the only source of truth.
- decisions are proposed, then recorded. a new decision is marked `(proposed)`
  and stops the loop until i agree. during the ui rebuild (m15.2–m15.7) agents decide and
  record without stopping (`decisions/0014`).
- backend first. every feature works from the terminal (`burk …`) before it gets
  a screen. the agents' cli is a real interface, not a debug tool.
- a file exists only from the milestone that needs it. record what was built,
  decided and deferred in the roadmap entry.
- `just check` must be green before a milestone is done.
- read `docs/engineering/rulebook.md` before any work: how to read the code,
  write docs and code, and report to the next session.

## layering (enforced by `domain/arch_test.go`)

    view/  ──►  domain/  ◄──  adapter/        cmd/ wires both

- `domain/` imports the stdlib and itself, minus `net/http`, `database/sql`,
  `archive/zip`, `os`, `os/exec`. it sees packs as `io/fs.FS`.
- each dependency has one home: cobra in `cmd/`, sqlite in `adapter/store/`,
  `archive/zip` in `adapter/packfs/`, `net/http` in `view/http/`, tsc and bun in
  `view/ui/`. the full table is in the technical design. a new one = a port, an
  adapter, a line in `cmd/wire.go`.
- `view/http` (browser) and `view/text` (agents) call the same services. neither
  holds logic the other lacks.

## conventions that bite

- test fixtures are built by the tests (`archive/zip`, generated images and
  audio). never a file from a real pack, not even a small one: the repo must never
  hold a bought asset.
- the index is a cache (`decisions/0002`). no migrations: change `schema.sql`,
  bump the version. nothing the owner decides goes in the db.
- `app.js` is committed (`decisions/0005`). after touching `view/ui/src`, run
  `just js`. `bun build` does not type-check: `just check` runs `tsc` via `bunx`.
- json shapes live in `view/http/api.go`, mirrored by hand in
  `view/ui/src/api.ts`; `contract_test.go` catches a missing field.
- ids are locator hashes (`decisions/0003`). manifests store locators, never ids.
