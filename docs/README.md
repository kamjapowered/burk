# docs

| where | what |
| --- | --- |
| [`product/brief.md`](product/brief.md) | **what burk is**: purpose, v1 / v2 scope, the stack, the spikes. read first |
| [`roadmap.md`](roadmap.md) | **the open plan**: where we are, the next milestones, the backlog |
| [`engineering/rulebook.md`](engineering/rulebook.md) | how agents read, write docs and code, and hand over. read before any work |
| [`engineering/process.md`](engineering/process.md) | how agents build it: tester, builder, reviewer, the checks, when to stop |
| [`engineering/technical-design.md`](engineering/technical-design.md) | the layers, where each dependency lives, the data, the two interfaces |
| [`design/ui.md`](design/ui.md) | the screens and their rules |
| [`decisions/`](decisions/) | one file per decision, numbered, dated |
| [`history/`](history/) | finished milestones, read only |

**rules.** the brief is the scope; it changes only when the owner changes it. a
finished milestone moves from `roadmap.md` to `history/milestones.md` when it is done. a decision
that outlives its milestone gets a file in `decisions/` (`NNNN-short-name.md`: the
decision, why, consequences, when to revisit). a decision is proposed first, and
recorded only once the owner agrees: `(proposed)` in its title until then. nothing
about this project lives outside `docs/` and `CLAUDE.md`: no agent memories.
