# 0003 — an asset's id is a hash of where it lives (2026-11-09, agreed)

**decision.** an asset's id is the first 10 base32 characters of the sha-256 of its
locator (`<root>/<pack path>[!/<nested zip>]!/<path inside>`), like
`k7q2m4xw9d`. not a rowid, not a content hash.

**why.** an agent runs `burk search`, then `burk info <id>` or `burk export <game>
<id>`, possibly after a re-index or a deleted cache: a rowid would point elsewhere
by then. a content hash would give 3,696 duplicate groups one id each, but the
manifest needs to know which pack an asset came from, for its licence. 10
characters (50 bits) keep the chance of a collision among ~120k assets around one
in 150,000, and the store's unique constraint turns one into an error, not a
silent mix-up. an id is a few tokens; a locator is dozens.

**consequences.** moving or renaming a pack changes its assets' ids. the manifest
stores locators, not ids, so exports survive it.

**revisit if** a collision ever happens: 12 characters.
