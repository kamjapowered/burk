-- the index: a cache rebuilt from the packs (decisions/0002). a change here
-- bumps store.Version.

CREATE TABLE packs (
    key    TEXT PRIMARY KEY,
    name   TEXT NOT NULL,
    kind   TEXT NOT NULL,
    path   TEXT NOT NULL,
    size   INTEGER NOT NULL,
    mtime  INTEGER, -- a zip on disk's, unix ns: what a refresh compares
    assets INTEGER NOT NULL DEFAULT 0, -- how many, so a refresh counts without a scan
    -- of the owner's tags its assets' search terms hold, '' for none: a
    -- refresh rewrites the terms of a pack whose tags.json entries differ
    tags_fingerprint TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '' -- why the pack could not be read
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
    crc32   INTEGER, -- null for an archive on disk: it is never opened
    mtime   INTEGER, -- a file of a folder or the loose pack, unix ns
    -- what the probe read; null when it did not or could not
    width       INTEGER, -- an image's, in pixels
    height      INTEGER,
    duration_ms INTEGER, -- a sound's length
    metadata    TEXT NOT NULL DEFAULT '' -- a json object of its tags' text, '' for none
);

-- every asset, of a pack or of a kind, comes in these orders: a page of the
-- whole collection reads one of them up to its limit (store/every.go). a
-- pack and a path are one locator, so no two assets share both.
CREATE INDEX assets_by_pack ON assets (pack, path);
CREATE INDEX assets_by_kind ON assets (kind, pack, path);

-- how many assets of each kind a pack holds, written with its assets: the
-- counts of every asset are sums of these, not a scan. a kind it has none
-- of has no row.
CREATE TABLE pack_kinds (
    pack   TEXT NOT NULL REFERENCES packs (key),
    kind   TEXT NOT NULL,
    assets INTEGER NOT NULL,
    PRIMARY KEY (pack, kind)
);

-- unified tags (derived + owner) for each asset, for fast tag filtering and
-- tag counts without scanning assets.
CREATE TABLE asset_tags (
    seq INTEGER NOT NULL REFERENCES assets (seq),
    tag TEXT NOT NULL,
    PRIMARY KEY (seq, tag)
);
CREATE INDEX asset_tags_by_tag ON asset_tags (tag, seq);

-- how many assets of each unified tag a pack holds, written with its assets
-- and recomputed on retag: counts of every asset sum these, not a scan.
CREATE TABLE pack_tags (
    pack   TEXT NOT NULL REFERENCES packs (key),
    tag    TEXT NOT NULL,
    assets INTEGER NOT NULL,
    PRIMARY KEY (pack, tag)
);

-- the index's generation: one row, bumped by every write that changes
-- assets or their search terms, and started at the build's time in unix ns,
-- so a page's cursor knows whether the order it came from still holds.
CREATE TABLE generation (n INTEGER NOT NULL);

-- the filter used for the last complete index: a different setting requires
-- reading all packs again, even if their stamps have not changed.
CREATE TABLE index_settings (hide_dotfiles INTEGER NOT NULL);
INSERT INTO index_settings (hide_dotfiles) VALUES (0);

-- search: the file's name, its folders, its pack's name, the unified tags
-- (derived + owner, decisions/0034), and the text of its embedded tags. the
-- default unicode61 tokenizer splits words at _ and -. content = '' with
-- columnsize = 0 keeps bm25() from penalizing assets that carry extra
-- derived or owner tags.
CREATE VIRTUAL TABLE assets_fts USING fts5 (
    name, folders, pack, tags, metadata,
    content = '', columnsize = 0
);
