# 0010 — agents commit, the owner pushes (2026-11-09, agreed)

**decision.** agents commit to `main` locally, two commits per milestone (tests,
then code, `engineering/process.md`). they never push. commits use the owner's git
identity and carry **no `Co-Authored-By` trailer**, so github shows the owner as the
only contributor.

**why.** the owner asked for the process to be as automated as possible, and a
commit per role is what makes "the tests were written first and left alone"
checkable. the owner does not want "Claude" listed as a contributor; the trailer is
the only thing that puts it there.

**consequences.** this replaces the siblings' "never commit". `git log` reads as
the roadmap: `mN: tests — …`, `mN: …`. a milestone is undone with two reverts.

**revisit if** the owner wants to review before each commit again.
