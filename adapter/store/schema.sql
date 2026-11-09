-- the index: a cache rebuilt from the packs (decisions/0002). a change here
-- bumps store.Version.

CREATE TABLE packs (
    key  TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    path TEXT NOT NULL,
    size INTEGER NOT NULL
);

-- an asset's seq is its rowid in assets_fts. it is declared, not implicit,
-- so a VACUUM cannot renumber it under the search.
CREATE TABLE assets (
    seq     INTEGER PRIMARY KEY,
    id      TEXT NOT NULL UNIQUE,
    locator TEXT NOT NULL UNIQUE,
    pack    TEXT NOT NULL REFERENCES packs (key),
    path    TEXT NOT NULL,
    kind    TEXT NOT NULL,
    size    INTEGER NOT NULL,
    crc32   INTEGER -- null while a loose file's crc32 is unknown
);

CREATE INDEX assets_by_pack ON assets (pack, path);

-- name search: the file's name, its folders, its pack's name. the default
-- unicode61 tokenizer splits words at _ and -.
CREATE VIRTUAL TABLE assets_fts USING fts5 (
    name, folders, pack,
    content = '', contentless_delete = 1
);
