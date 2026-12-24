# 0019 — every asset (2026-11-10, agreed, delegated)

**decision.** a search with no word and no tag is every asset, of its kind and
pack: `burk search`, `/api/search?q=`, and the start screen. the tester's:

- **no word is no term.** `burk search`, `""`, `*`, `-` and `--tag ""` all list
  every asset; `ErrNoWord` is gone. a kind alone lists every asset of it.
- **the order is pack key, then path**, bytes: a nested zip follows its pack,
  as its key does. a search with words keeps rank, path, id.
- `/` is the grid of every asset under the kind tabs (replacing 0015's start
  screen: no tabs, "search n assets in m packs"). the heading is "n assets"
  ("1 asset") with no words and no tag, else "n found" (`headingText`). the keys
  are those of results. the pack select alone lists its pack.

the builder's:

- **the order reads by index and stops at the limit.** `assets_by_pack (pack,
  path)` and a new `assets_by_kind (kind, pack, path)`. a pack and a path are
  one locator, so no id breaks ties; the cursor carries the pack.
- **the counts are sums, not a scan.** `pack_kinds (pack, kind, assets)` is
  written with each pack's assets and cleared with them; every asset's counts
  sum it over the packs the filter selects. `KindCounts` reads it too.
- a word search puts `+` on kind and pack: with the kind index, sqlite walked
  it for `door* --pack kenney --type audio` (181 ms, not 2 ms).
- a pack filter is the byte range `[key, key!0)` with `= key or >= key!/` as a
  check, so the index serves it in order; the meaning is unchanged.
- every asset of a kind with none, or an empty index, says "no assets".
- schema version 8.

**measured** (2026-11-10, the real index, 118,084 assets, best of five, limit
50): no terms 0.16 ms and `--type audio` 0.17 ms (85 and 54 ms before, the
tester's), `--type font` 0.17 ms, the kenney pack alone 0.28 ms (110 ms), a
page deep in either 0.18 ms. `door*` 3.7 ms and `tree` 3.1 ms, as before. a full
index 2.2 s, from 1.95 s: the kind index costs ~170 ms of it, inside 3 s.

**revisit** if the full index nears 3 s: the kind index is the first to weigh.
