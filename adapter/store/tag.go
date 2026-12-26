package store

import (
	"database/sql"
	"errors"
	"fmt"
	"path"
	"slices"
	"strings"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

// TagFingerprints returns every pack's key and the fingerprint of the tags
// its search terms hold: "" for none.
func (s *Store) TagFingerprints() (map[string]string, error) {
	rows, err := s.db.Query(`SELECT key, tags_fingerprint FROM packs`)
	if err != nil {
		return nil, fmt.Errorf("read tag fingerprints: %w", err)
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var key, fp string
		if err := rows.Scan(&key, &fp); err != nil {
			return nil, fmt.Errorf("read tag fingerprints: %w", err)
		}
		out[key] = fp
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read tag fingerprints: %w", err)
	}
	return out, nil
}

// termRow is what an asset's search terms and derived tags are made of.
type termRow struct {
	seq           int64
	locator, path string
	kind          string
	durationMS    sql.NullInt64
	metadata      string // the column as stored
}

// Retag rewrites the unified tags, pack tag counts, and search terms of the
// pack with t.Key using t's owner tags while preserving derived tags, and
// records t.Fingerprint, in one transaction. a contentless fts row cannot
// be updated in part, so each is deleted and written whole. a pack no
// longer there, removed by another refresh since, has nothing to retag.
func (s *Store) Retag(t port.PackTags) (err error) {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	defer func() {
		if err != nil {
			tx.Rollback()
		}
	}()
	var name string
	err = tx.QueryRow(`SELECT name FROM packs WHERE key = ?`, t.Key).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return tx.Commit()
	}
	if err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	rows, err := tx.Query(`SELECT seq, locator, path, kind, duration_ms, metadata FROM assets WHERE pack = ?`, t.Key)
	if err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	var assets []termRow
	for rows.Next() {
		var r termRow
		if err := rows.Scan(&r.seq, &r.locator, &r.path, &r.kind, &r.durationMS, &r.metadata); err != nil {
			rows.Close()
			return fmt.Errorf("tag %s: %w", t.Key, err)
		}
		assets = append(assets, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	if err := deletePackFTS(tx, t.Key); err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	for _, q := range []string{
		`DELETE FROM asset_tags WHERE seq IN (SELECT seq FROM assets WHERE pack = ?)`,
		`DELETE FROM pack_tags WHERE pack = ?`,
	} {
		if _, err := tx.Exec(q, t.Key); err != nil {
			return fmt.Errorf("tag %s: %w", t.Key, err)
		}
	}
	terms, err := tx.Prepare(insertTerms)
	if err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	defer terms.Close()
	tagStmt, err := tx.Prepare(insertAssetTag)
	if err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	defer tagStmt.Close()
	packTagCounts := map[string]int{}
	for _, a := range assets {
		md, err := decodeMetadata(a.metadata)
		if err != nil {
			return fmt.Errorf("tag %s: %s: %w", t.Key, a.locator, err)
		}
		dur := time.Duration(a.durationMS.Int64) * time.Millisecond
		derived := model.DeriveTags(model.Kind(a.kind), name, a.path, dur, md)
		tags := unifiedTags(derived, t, a.locator)
		if _, err := terms.Exec(a.seq, path.Base(a.path), folders(a.path), name, strings.Join(tags, " "), metadataWords(md)); err != nil {
			return fmt.Errorf("tag %s: search terms of %s: %w", t.Key, a.locator, err)
		}
		for _, tag := range tags {
			if _, err := tagStmt.Exec(a.seq, tag); err != nil {
				return fmt.Errorf("tag %s: tag %s of %s: %w", t.Key, tag, a.locator, err)
			}
			packTagCounts[tag]++
		}
	}
	if err := insertPackTags(tx, t.Key, packTagCounts); err != nil {
		return fmt.Errorf("tag %s: pack tags: %w", t.Key, err)
	}
	if _, err := tx.Exec(`UPDATE packs SET tags_fingerprint = ? WHERE key = ?`, t.Fingerprint, t.Key); err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	if err := bumpGeneration(tx); err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("tag %s: commit: %w", t.Key, err)
	}
	return nil
}

// unifiedTags returns the sorted, deduplicated union of derived tags and
// owner tags (pack + asset) for the asset at locator.
func unifiedTags(derived []string, t port.PackTags, locator string) []string {
	owner := t.Assets[locator]
	if len(t.Pack) == 0 && len(owner) == 0 {
		return derived
	}
	out := make([]string, 0, len(derived)+len(t.Pack)+len(owner))
	out = append(out, derived...)
	out = append(out, t.Pack...)
	out = append(out, owner...)
	slices.Sort(out)
	return slices.Compact(out)
}

// insertPackTags writes the aggregated tag counts for packKey into pack_tags.
func insertPackTags(tx *sql.Tx, packKey string, counts map[string]int) error {
	if len(counts) == 0 {
		return nil
	}
	stmt, err := tx.Prepare(`INSERT INTO pack_tags (pack, tag, assets) VALUES (?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for tag, n := range counts {
		if _, err := stmt.Exec(packKey, tag, n); err != nil {
			return err
		}
	}
	return nil
}
