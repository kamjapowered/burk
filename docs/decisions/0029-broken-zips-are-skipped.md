# 0029 broken zips are skipped (2026-12-24, agreed)

decision: a broken zip is listed as unreadable with a warning on stderr, the command exits 0, and it is retried only when the file changes. it lands in `m18.3`.

why: one bad download must not stop the rest of the collection from being searched.
