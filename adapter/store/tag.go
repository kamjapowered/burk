package store

import (
	"database/sql"
	"errors"
	"fmt"
	"path"
	"slices"
	"strings"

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

// termRow is what an asset's search terms are made of.
type termRow struct {
	seq           int64
	locator, path string
	metadata      string // the column as stored
}

// Retag rewrites the search terms of the pack with t.Key with t's tags, and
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
	rows, err := tx.Query(`SELECT seq, locator, path, metadata FROM assets WHERE pack = ?`, t.Key)
	if err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	var assets []termRow
	for rows.Next() {
		var r termRow
		if err := rows.Scan(&r.seq, &r.locator, &r.path, &r.metadata); err != nil {
			rows.Close()
			return fmt.Errorf("tag %s: %w", t.Key, err)
		}
		assets = append(assets, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	if _, err := tx.Exec(`DELETE FROM assets_fts WHERE rowid IN (SELECT seq FROM assets WHERE pack = ?)`, t.Key); err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	terms, err := tx.Prepare(insertTerms)
	if err != nil {
		return fmt.Errorf("tag %s: %w", t.Key, err)
	}
	defer terms.Close()
	for _, a := range assets {
		md, err := decodeMetadata(a.metadata)
		if err != nil {
			return fmt.Errorf("tag %s: %s: %w", t.Key, a.locator, err)
		}
		if _, err := terms.Exec(a.seq, path.Base(a.path), folders(a.path), name, assetWords(t, a.locator), metadataWords(md)); err != nil {
			return fmt.Errorf("tag %s: search terms of %s: %w", t.Key, a.locator, err)
		}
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

// assetWords is the tags column of the asset at locator: t's words for the
// whole pack, then its own.
func assetWords(t port.PackTags, locator string) string {
	return strings.Join(slices.Concat(t.Pack, t.Assets[locator]), " ")
}
