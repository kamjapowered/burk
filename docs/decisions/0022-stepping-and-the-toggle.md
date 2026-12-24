# 0022 — stepping and the toggle (2026-11-10, agreed, delegated)

**decision.** ← and → on the asset page, and `x` as a toggle, as built in
m15.11, where `design/ui.md` left a choice (`decisions/0014`). the tester's:

- ← and → step one index in the grid's order; ↑ ↓ do nothing. the url is
  replaced, not pushed; nothing happens at either end.
- they work only on a page opened from a grid that holds the asset. a page
  loaded by url has neither the keys nor the legend rows.
- the legend leads with `←` previous and `→` next; their keycaps press the
  arrow keys.
- → past the fetched hits fetches the next page. back lands on the asset
  ended on: selected, in view, focused, in the chosen panel; → goes on.
- a step pauses the old page's audio (it leaves, as `decisions/0016`).
- `x` and its button toggle everywhere: "put in bag" / "take out", keycap
  `x`. the legend's x row says the same of the selected asset, else the
  chosen panel's, else "put in bag". a chosen panel showing a bag asset
  the grid lacks stays on it when taken out.

the builder's:

- **the grid is in the history entry.** `openAsset` pushes `{ grid: <the
  grid's page> }`; a page steps while that is the page the grid holds and
  the grid holds the asset. a followed link (`{ followed }`) never steps.
- **a step selects in the grid**, detached as it is: the selection is the
  asset ended on, so the chosen panel follows. `spots.back` scrolls to a
  selection moved since the spot was noted, as little as shows it, and
  notes it; the select counts as a pick, so no older seek survives it.
- the asset is read from the url, not the drawn page: a step may follow a
  step before the page has its asset. a hit that lands late is dropped.
- **a step keeps the page it leaves on screen** until the next is read, no
  blank between; the asset and its pack are asked together (the pack from
  the side's cache, named by the grid's hit). a failed fetch says so on the
  asset page's error line.
- `hitAt` fetches pages of 200, one at a time (`grid_reach.ts`).

**why.** the pilot found going back and forth slow; one index in the
grid's order is what the grid shows next.

**revisit** if stepping is felt slow; x on many is `decisions/0025`.
