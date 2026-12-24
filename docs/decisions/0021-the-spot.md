# 0021 — the spot (2026-11-10, agreed, delegated)

**decision.** a tab's **spot** is where its grid was left: its scroll and its
selected asset. as built in m15.10, where `design/ui.md` left a choice
(`decisions/0014`). the tester's:

- a tab keeps its spot while the query is the same (`sameQuery`: the screen,
  words, pack and tag; the kind alone differs), restored on a tab click and on
  the browser's back and forward.
- **the carried selection beats the kept one.** a switch selects the asset
  selected before it when the new tab holds it (`tabHolds`: all, or its kind),
  shown in the chosen panel; the scroll moves from the kept spot only as far as
  shows it. with nothing selected, or a tab lacking it, the kept spot shows.
- spots belong to the current query only: a new one starts at the top, its
  tabs with no spot, and the old query's are forgotten.
- back from an asset, its slot is selected, in view and focused; → goes on.

the builder's:

- **a carried asset past the loaded pages is fetched to**: `grid.seek` walks
  the pages after the loaded hits, 2,000 at a time (the server's largest),
  until one holds it. the cursors are keysets, so the pages cannot be asked
  in parallel; no backend feature (an asset's position in a search) was built.
  the wait says `loading <n> of <total>`; a selection made meanwhile (a click,
  a key) wins, and the seek stops.
- the spot is noted as a route starts (`Spots.leave`), from the grid while it
  is in the page; the asset page and the export screen leave the spot as it was.
  a switch while a place is unsettled, nothing picked since, keeps the carry
  and the spot untouched; a page with no grid ends the place and its seek.
- a kept selection is selected where it was left, never scrolled to.
- the pure part (`sameQuery`, `tabHolds`) and the keeper (`createSpots`) are
  one file, `grid_spot.ts`; `main.ts` calls it from `fillGrid` and `keptGrid`.

**measured** (2026-11-10, the real index, 118,084 assets, headless shell): the
last sound of audio carried to all (index 116,792) 630 ms, 60 pages; the
last model 649 ms; within a first page 37 ms. a walk of every page from bun,
no browser, 387 ms.

**revisit** if a deep carry is felt slow: a search's `offset`, or an asset's
position in it, would let the pages be fetched in parallel (backend first).
