# process

project-specific loop on top of [hall's multi-agent laws](/Users/vistor/piwa/hall/laws/multi-agent/0000_index.md) (profiles, quota reserve, and token budget).

how burk gets built: by agents, from the specs, against tests written before the
code. one orchestrator, three roles per milestone, each role a fresh agent.

## the loop

every role reads `rulebook.md` first and reports in its shape (handing over).

the owner starts a session and says what to build ("build m3", "build phase a").
that session is the **orchestrator**: it reads `roadmap.md`, and for each milestone
spawns three subagents in turn. a subagent starts with an empty context, which is
the fresh session per feature: nobody clears anything by hand. the orchestrator
keeps only their reports, so it can run a whole phase.

```
 orchestrator ─► tester ──► commit "mN: tests — …"     (red, for the right reason)
              ─► builder ─► commit "mN: …"             (green, tests untouched)
              ─► reviewer ─► findings ─► builder again (at most twice)
              ─► roadmap entry updated, next milestone
```

### 1. tester

- reads `product/brief.md`, `engineering/technical-design.md`, `design/ui.md`, the
  decisions it cites and the milestone's entry. nothing else of the plan.
- writes the milestone's **acceptance tests**: what the entry promises, as tests.
  each `[ ]` in the entry is covered by at least one test, named after it.
- adds just enough non-test code for the tests to compile: types and signatures
  whose bodies return zero values or `errors.New("todo")`. so the tests fail on
  their assertions, not on the build.
- runs them, and confirms each fails for the reason it should.
- commits the tests and the stubs: `mN: tests — <title>`. reports the commit.

### 2. builder

- reads the same docs and the tester's commit.
- makes the tests pass. it **never edits a file the tester's commit added or
  changed under `_test.go`, `testdata/`, `*.test.ts` or `e2e/`**; stubs it may
  replace. `just untouched <sha>` checks it.
- if a test looks wrong, it stops and says why. the orchestrator decides: a real
  mistake goes back to a tester; a gap in the spec goes to the owner.
- `just check` green, then the real collection: the milestone's command or
  `just real`, read only.
- updates the roadmap entry (built, decided, deferred) and `README.md`, commits
  `mN: <title>`.

### 3. reviewer

- a fresh agent that did not write the code. read only. it gets the milestone and
  the two shas, not the builder's report.
- checks the diff of both commits against the docs: does the code do what the brief
  and the entry say, and only that (scope)? does it pass the tests by special-casing
  them? does it keep the layers (`decisions/0001`)? does a comment mention a
  milestone, an old version, or a test?
- runs `just check` and `just untouched <sha>` itself.
- returns findings, each with the file, the line and why. no findings, the
  milestone is done.

findings go back to a builder with the list. after two rounds with findings left,
the orchestrator stops and asks the owner.

## when the orchestrator stops for the owner

- **the end of a phase.** the owner tries it: phase a `burk index` on the real
  collection, phase b the cli, phase c the browser. their findings become
  milestones.
- **a new decision.** anything the docs do not settle is written as a proposed
  decision, and waits.
- **a spec gap or a doubted test**, and a gate still red after two rounds.
- **anything beyond reading the packs**, and any export into a real game.

nothing is pushed. the owner pushes.

## commits

two per milestone: the tests, then the code. the tester's commit is the record of
what was promised before the code existed, and `git diff <sha> HEAD` over the test
files must be empty. commits are authored by the owner's git identity, with no
co-author trailer (`decisions/0010`). `docs/` and `CLAUDE.md` are gitignored: the
roadmap is updated, never committed.

## checks the agents cannot argue with

- `just check`: gofmt, vet, `tsc`, the bundle's freshness, `bun test`, `go test
  -race`, the browser checks (`decisions/0009`).
- `just untouched <sha>`: the tester's files are as the tester left them.
- `just real`: the spike's numbers against the real collection, with budgets. it
  fails when a full index takes over 3 s or a search over 5 ms.
- golden files for `burk search` and `burk info` output, changed only by a tester.
