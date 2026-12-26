# process

how agents build burk, on top of [hall's multi-agent laws](/Users/vistor/piwa/hall/laws/multi-agent/0000_index.md). one orchestrator, and per milestone a tester, a builder and a reviewer, each a fresh agent.

## the loop

the owner says what to build ("build m18.3"). that session is the orchestrator: it reads `docs/status.md` and `docs/roadmap.md`, and runs the three roles in turn.

1. tester: reads the milestone's entry, the docs and decisions it needs. writes acceptance tests covering every `[ ]`, adds only the stubs they need to compile, confirms each fails for the right reason with targeted tests only (never full `just e2e` or `just check`), commits `mN: tests — <title>`.
2. builder: makes them pass without editing the tester's `_test.go`, `testdata/`, `*.test.ts` or `e2e/` files. a test that looks wrong is reported, not fixed. runs only targeted tests for its changes (`just ts`, `just js`, and the affected test files), updates the roadmap entry and `README.md`, commits `mN: <title>`.
3. reviewer & gate (in parallel): the reviewer did not write the code and gets the milestone and two shas, not the builder's report. it checks both commits against the docs (scope, special-casing of tests, layers, comments) without running the full suite. the orchestrator runs `just untouched <sha>`, `just check`, and (when indexing, search or serving changed) `just real` once in parallel.

for small ui or polish slices, skip the separate tester agent: one builder writes the code and tests, one cross-vendor reviewer checks both, and the orchestrator runs the full gate once. keep the separate frozen tester commit for backend, domain, and data-contract slices.

findings go back to a builder. after two rounds with findings left, stop and ask the owner.

## when to stop for the owner

- the end of a phase: the owner tries it.
- anything the docs do not settle: write a `(proposed)` decision and wait.
- a spec gap, a doubted test, or a gate still red after two rounds.
- anything beyond reading the packs, and any export into a real game.

## milestones

- the roadmap entry says what was built, decided and deferred. once done, it moves to `docs/milestones/<id>.md` and is frozen.
- commits follow `decisions/0010`. nothing is pushed.

## gates

- `just check`: docs-check, gofmt, vet, `tsc`, the bundle's freshness, `bun test`, `go test -race`, the browser checks.
- `just untouched <sha>`: the tester's files are as the tester left them.
- `just real`: the real collection, read only, against time budgets.
- golden files for `burk search` and `burk info` change only by a tester.

## code

- one concept, one name, everywhere: `pack`, `asset`, `root`, `key`, `locator`, `id`, `kind`, `licence`, `manifest`, `game`. a new concept is named in `docs/data.md` before it gets code.
- names you can grep. no `util`, `common`, `helpers`, `misc` or `types` packages or files. a file is named after its concept.
- files under about 300 lines, split by concept.
- dependencies are passed in and built in `cmd/wire.go`. no `init()` side effects, no package state, no reflection, no default exports or `any` in ts.
- errors say what was being done and on what. a cli error says what to run next.
- comments say why, as the code is now. each package opens with one comment: its job and what it must not import. no milestone numbers, history or commented-out code.
- nothing for later: a port exists because something calls it.
- a test's name is the sentence it proves.
