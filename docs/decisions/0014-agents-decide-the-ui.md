# 0014 — agents decide the ui rebuild (2026-11-10, agreed)

**decision.** for the ui rebuild (m15.2–m15.7) the owner hands over deciding and
coding. the orchestrator runs the milestones end to end without stopping for the
owner, and decides what `design/ui.md`, the figma file (`decisions/0013`) and the
code leave open. such a decision is written as a normal decision file, marked
`(agreed, delegated)` instead of `(proposed)`, and does not stop the loop.

**why.** the owner said so on 2026-11-10, after agreeing the design: "i don't
want to be involved in the process of deciding or coding, i think you can handle
it."

**what still stops the loop** (`engineering/process.md`): a gate red after two
review rounds; anything beyond reading the packs; any export into a real game;
a change to the brief's scope (v1). nothing is pushed.

**how to decide.** the figma file wins over taste; the code's behaviour wins over
the figma file when they disagree on what burk does (report it in the entry). a
feature the design shows but the backend lacks is built backend first, cli
included, in its own milestone. prefer the smaller change.

**revisit** when the rebuild is done (m15.7): the owner's pilot resumes, and
this delegation ends unless the owner extends it.

**extended (2026-11-10, agreed).** the owner extended it to the flow
milestones m15.8–m15.14, the same way: "build all, delegated".
