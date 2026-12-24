# 0002 — the index is a cache: no migrations (2026-11-09, agreed)

**decision.** `~/.cache/burk/index.db` holds only what can be rebuilt from the
packs. its schema is one embedded `schema.sql`, its version `PRAGMA user_version`.
a db with any other version is emptied and rebuilt in place, under the write
lock, so two first runs never delete the file under each other: no goose, no migrations, no
sqlx (plain `database/sql`). what the owner decides (licence confirmations) lives
in `~/.config/burk/licences.json`, never in the db.

**why.** the brief: "deleting it resets burk". a full index takes about a second
(the spikes), so a migration would protect nothing worth its code. the one thing
burk learns from the owner, which licence file is right, would be lost with the
cache if it lived there.

**consequences.** a schema change is an edit to `schema.sql` and a bump of the
version constant. nothing in the db may be the only copy of anything.

**revisit if** the index ever holds something slow to rebuild (rendered glb
thumbnails are files in the thumb cache, not rows) or something the owner typed.
