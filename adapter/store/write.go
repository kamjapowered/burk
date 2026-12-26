package store

import (
	"database/sql"
	"fmt"
	"path"
	"strings"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

// ReplacePack is ReplaceStamped for a pack with no stamps.
func (s *Store) ReplacePack(p model.Pack, assets []model.Asset) error {
	return s.ReplaceStamped(port.Stamped{Pack: p, Assets: assets})
}

// ReplaceStamped replaces the pack's row, its stamps and all its assets, in
// one transaction. an id already held by another locator fails it, naming
// both. an unreadable pack takes the packs nested in it out with it, so a
// run stopped after this write leaves none behind.
func (s *Store) ReplaceStamped(st port.Stamped) (err error) {
	p := st.Pack
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer func() {
		if err != nil {
			tx.Rollback()
		}
	}()
	if err := replacePack(tx, st); err != nil {
		return err
	}
	if err := bumpGeneration(tx); err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("index %s: commit: %w", p.Key, err)
	}
	return nil
}

// replacePack keeps only the last occurrence of a pack, including during
// a rebuild where the same nested zip name can be listed twice.
func replacePack(tx *sql.Tx, st port.Stamped) error {
	p := st.Pack
	if err := clearPack(tx, p.Key); err != nil {
		return err
	}
	if p.Error != "" {
		if err := clearNested(tx, p.Key); err != nil {
			return err
		}
	}
	return insertPack(tx, st)
}

// insertPack writes a pack into a transaction that holds no row for its key.
func insertPack(tx *sql.Tx, st port.Stamped) error {
	p := st.Pack
	if st.ModTimes != nil && len(st.ModTimes) != len(st.Assets) {
		return fmt.Errorf("index %s: %d mtimes for %d assets", p.Key, len(st.ModTimes), len(st.Assets))
	}
	if _, err := tx.Exec(`INSERT INTO packs (key, name, kind, path, size, mtime, assets, tags_fingerprint, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		p.Key, p.Name, string(p.Kind), p.Path, p.Size, unixNano(st.ModTime), len(st.Assets), st.Tags.Fingerprint, p.Error); err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	if err := insertAssets(tx, p, st); err != nil {
		return err
	}
	if _, err := tx.Exec(`INSERT INTO pack_kinds (pack, kind, assets) SELECT pack, kind, count(*) FROM assets WHERE pack = ? GROUP BY kind`, p.Key); err != nil {
		return fmt.Errorf("index %s: count its kinds: %w", p.Key, err)
	}
	return nil
}

// RemovePacks removes the packs with keys and their assets, in one
// transaction.
func (s *Store) RemovePacks(keys []string) (err error) {
	if len(keys) == 0 {
		return nil
	}
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("remove packs: %w", err)
	}
	defer func() {
		if err != nil {
			tx.Rollback()
		}
	}()
	for _, k := range keys {
		if err := clearPack(tx, k); err != nil {
			return err
		}
	}
	if err := bumpGeneration(tx); err != nil {
		return fmt.Errorf("remove packs: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("remove packs: commit: %w", err)
	}
	return nil
}

// clearPack deletes the pack with key, its assets, their search terms,
// unified tags, and counts.
func clearPack(tx *sql.Tx, key string) error {
	if err := deletePackFTS(tx, key); err != nil {
		return fmt.Errorf("index %s: clear: %w", key, err)
	}
	for _, q := range []string{
		`DELETE FROM asset_tags WHERE seq IN (SELECT seq FROM assets WHERE pack = ?)`,
		`DELETE FROM pack_tags WHERE pack = ?`,
		`DELETE FROM pack_kinds WHERE pack = ?`,
		`DELETE FROM assets WHERE pack = ?`,
		`DELETE FROM packs WHERE key = ?`,
	} {
		if _, err := tx.Exec(q, key); err != nil {
			return fmt.Errorf("index %s: clear: %w", key, err)
		}
	}
	return nil
}

// deletePackFTS removes every asset of pack key from the contentless fts5
// index using its exact indexed column values.
func deletePackFTS(tx *sql.Tx, key string) error {
	rows, err := tx.Query(`
		SELECT a.seq, a.path, p.name, a.metadata,
		       coalesce((SELECT group_concat(tag, ' ') FROM (SELECT tag FROM asset_tags WHERE seq = a.seq ORDER BY tag)), '')
		FROM assets a
		JOIN packs p ON p.key = a.pack
		WHERE a.pack = ?`, key)
	if err != nil {
		return err
	}
	type ftsRow struct {
		seq                          int64
		path, packName, mdText, tags string
	}
	var list []ftsRow
	for rows.Next() {
		var r ftsRow
		if err := rows.Scan(&r.seq, &r.path, &r.packName, &r.mdText, &r.tags); err != nil {
			rows.Close()
			return err
		}
		list = append(list, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if len(list) == 0 {
		return nil
	}
	del, err := tx.Prepare(`INSERT INTO assets_fts (assets_fts, rowid, name, folders, pack, tags, metadata) VALUES ('delete', ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer del.Close()
	for _, r := range list {
		md, err := decodeMetadata(r.mdText)
		if err != nil {
			return err
		}
		if _, err := del.Exec(r.seq, path.Base(r.path), folders(r.path), r.packName, r.tags, metadataWords(md)); err != nil {
			return err
		}
	}
	return nil
}

// clearNested clears every pack nested in the pack with key: those keyed in
// [<key>!/, <key>!0).
func clearNested(tx *sql.Tx, key string) error {
	rows, err := tx.Query(`SELECT key FROM packs WHERE key >= ? AND key < ?`, key+"!/", key+"!0")
	if err != nil {
		return fmt.Errorf("index %s: list its nested packs: %w", key, err)
	}
	defer rows.Close()
	var nested []string
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			return fmt.Errorf("index %s: list its nested packs: %w", key, err)
		}
		nested = append(nested, k)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("index %s: list its nested packs: %w", key, err)
	}
	for _, k := range nested {
		if err := clearPack(tx, k); err != nil {
			return err
		}
	}
	return nil
}

// insertAssets writes the rows of st's assets, their unified tags, pack tag
// counts, and search terms, with st.ModTimes[i] as st.Assets[i]'s mtime when
// it is given, and st.Tags.
func insertAssets(tx *sql.Tx, p model.Pack, st port.Stamped) error {
	assets, mtimes := st.Assets, st.ModTimes
	row, err := tx.Prepare(`INSERT INTO assets (id, locator, pack, path, kind, size, crc32, mtime, width, height, duration_ms, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer row.Close()
	terms, err := tx.Prepare(insertTerms)
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer terms.Close()
	tagStmt, err := tx.Prepare(insertAssetTag)
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer tagStmt.Close()
	packTagCounts := map[string]int{}
	for i, a := range assets {
		var crc, mtime any
		if a.HasCRC32 {
			crc = int64(a.CRC32)
		}
		if mtimes != nil {
			mtime = unixNano(mtimes[i])
		}
		res, err := row.Exec(a.ID, a.Locator, a.Pack, a.Path, string(a.Kind), a.Size, crc, mtime,
			nullZero(int64(a.Width)), nullZero(int64(a.Height)), nullZero(a.Duration.Milliseconds()), encodeMetadata(a.Metadata))
		if err != nil {
			var held string
			if tx.QueryRow(`SELECT locator FROM assets WHERE locator = ?`, a.Locator).Scan(&held) == nil {
				return fmt.Errorf("index %s: the pack lists %s twice: its zip holds two entries with that path", p.Key, a.Locator)
			}
			if tx.QueryRow(`SELECT locator FROM assets WHERE id = ?`, a.ID).Scan(&held) == nil {
				return fmt.Errorf("index %s: %s and %s share the id %s: an id collision, see decisions/0003", p.Key, held, a.Locator, a.ID)
			}
			return fmt.Errorf("index %s: %s: %w", p.Key, a.Locator, err)
		}
		rowid, err := res.LastInsertId()
		if err != nil {
			return fmt.Errorf("index %s: %s: %w", p.Key, a.Locator, err)
		}
		derived := model.DeriveTags(a.Kind, p.Name, a.Path, a.Duration, a.Metadata)
		tags := unifiedTags(derived, st.Tags, a.Locator)
		if _, err := terms.Exec(rowid, path.Base(a.Path), folders(a.Path), p.Name, strings.Join(tags, " "), metadataWords(a.Metadata)); err != nil {
			return fmt.Errorf("index %s: search terms of %s: %w", p.Key, a.Locator, err)
		}
		for _, tag := range tags {
			if _, err := tagStmt.Exec(rowid, tag); err != nil {
				return fmt.Errorf("index %s: tag %s of %s: %w", p.Key, tag, a.Locator, err)
			}
			packTagCounts[tag]++
		}
	}
	if err := insertPackTags(tx, p.Key, packTagCounts); err != nil {
		return fmt.Errorf("index %s: pack tags: %w", p.Key, err)
	}
	return nil
}

// insertTerms writes an asset's search terms: name, folders, pack name, tags
// and metadata.
const (
	insertTerms    = `INSERT INTO assets_fts (rowid, name, folders, pack, tags, metadata) VALUES (?, ?, ?, ?, ?, ?)`
	insertAssetTag = `INSERT INTO asset_tags (seq, tag) VALUES (?, ?)`
)

// folders returns the folders of the slash-separated path p, space-separated.
func folders(p string) string {
	dir := path.Dir(p)
	if dir == "." {
		return ""
	}
	return strings.ReplaceAll(dir, "/", " ")
}

// nullZero is n, or null for 0: an unknown width, height or duration.
func nullZero(n int64) any {
	if n == 0 {
		return nil
	}
	return n
}

// unixNano is t in unix nanoseconds, or null for the zero time.
func unixNano(t time.Time) any {
	if t.IsZero() {
		return nil
	}
	return t.UnixNano()
}
