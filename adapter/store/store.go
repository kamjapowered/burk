// Package store is the index: sqlite with fts5, its schema one embedded
// schema.sql. It is the only package that imports database/sql and sqlite.
package store

import (
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"os"
	"path"
	"strings"

	_ "modernc.org/sqlite"

	"burk/domain/model"
	"burk/domain/port"
)

// Version is the schema's version, kept in PRAGMA user_version. a db with
// another version is deleted and rebuilt (decisions/0002).
const Version = 2

//go:embed schema.sql
var schema string

// Store is an open index.
type Store struct {
	db *sql.DB
}

var _ port.Index = (*Store)(nil)

// Open opens the index at path, creating it, or rebuilding it when its
// version is not Version.
func Open(path string) (*Store, error) {
	db, err := connect(path)
	if err != nil {
		return nil, err
	}
	var v int
	if err := db.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil {
		db.Close()
		return nil, fmt.Errorf("open index %s: %w", path, err)
	}
	if v == Version {
		return &Store{db: db}, nil
	}
	// another version, or a new file: start from an empty one.
	if err := db.Close(); err != nil {
		return nil, fmt.Errorf("close index %s: %w", path, err)
	}
	for _, p := range []string{path, path + "-wal", path + "-shm"} {
		if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, fmt.Errorf("delete the old index: %w", err)
		}
	}
	if db, err = connect(path); err != nil {
		return nil, err
	}
	if _, err := db.Exec(schema + fmt.Sprintf("\nPRAGMA user_version = %d;", Version)); err != nil {
		db.Close()
		return nil, fmt.Errorf("create index %s: %w", path, err)
	}
	return &Store{db: db}, nil
}

// connect opens the db at path in wal, waiting up to 5 s for another writer,
// and taking the write lock when a transaction begins so that a wait happens
// there and not halfway through it.
func connect(path string) (*sql.DB, error) {
	dsn := "file:" + path + "?_pragma=journal_mode(wal)&_pragma=busy_timeout(5000)&_pragma=synchronous(normal)&_txlock=immediate"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open index %s: %w", path, err)
	}
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, fmt.Errorf("open index %s: %w", path, err)
	}
	return db, nil
}

// Close closes the index.
func (s *Store) Close() error {
	return s.db.Close()
}

// ReplacePack replaces the pack's row and all its assets, in one transaction.
// an id already held by another locator fails it, naming both.
func (s *Store) ReplacePack(p model.Pack, assets []model.Asset) (err error) {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer func() {
		if err != nil {
			tx.Rollback()
		}
	}()
	for _, q := range []string{
		`DELETE FROM assets_fts WHERE rowid IN (SELECT seq FROM assets WHERE pack = ?)`,
		`DELETE FROM assets WHERE pack = ?`,
		`DELETE FROM packs WHERE key = ?`,
	} {
		if _, err := tx.Exec(q, p.Key); err != nil {
			return fmt.Errorf("index %s: clear: %w", p.Key, err)
		}
	}
	if _, err := tx.Exec(`INSERT INTO packs (key, name, kind, path, size) VALUES (?, ?, ?, ?, ?)`,
		p.Key, p.Name, string(p.Kind), p.Path, p.Size); err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	if err := insertAssets(tx, p, assets); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("index %s: commit: %w", p.Key, err)
	}
	return nil
}

// insertAssets writes the rows of p's assets and their search terms.
func insertAssets(tx *sql.Tx, p model.Pack, assets []model.Asset) error {
	row, err := tx.Prepare(`INSERT INTO assets (id, locator, pack, path, kind, size, crc32) VALUES (?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer row.Close()
	terms, err := tx.Prepare(`INSERT INTO assets_fts (rowid, name, folders, pack) VALUES (?, ?, ?, ?)`)
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer terms.Close()
	for _, a := range assets {
		var crc any
		if a.HasCRC32 {
			crc = int64(a.CRC32)
		}
		res, err := row.Exec(a.ID, a.Locator, a.Pack, a.Path, string(a.Kind), a.Size, crc)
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
		if _, err := terms.Exec(rowid, path.Base(a.Path), folders(a.Path), p.Name); err != nil {
			return fmt.Errorf("index %s: search terms of %s: %w", p.Key, a.Locator, err)
		}
	}
	return nil
}

// folders returns the folders of the slash-separated path p, space-separated.
func folders(p string) string {
	dir := path.Dir(p)
	if dir == "." {
		return ""
	}
	return strings.ReplaceAll(dir, "/", " ")
}

// Packs returns every pack, sorted by key.
func (s *Store) Packs() ([]model.Pack, error) {
	rows, err := s.db.Query(`SELECT key, name, kind, path, size FROM packs ORDER BY key`)
	if err != nil {
		return nil, fmt.Errorf("list packs: %w", err)
	}
	defer rows.Close()
	var out []model.Pack
	for rows.Next() {
		var p model.Pack
		var kind string
		if err := rows.Scan(&p.Key, &p.Name, &kind, &p.Path, &p.Size); err != nil {
			return nil, fmt.Errorf("list packs: %w", err)
		}
		p.Kind = model.PackKind(kind)
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list packs: %w", err)
	}
	return out, nil
}

// Assets returns the assets of the pack whose key is pack, sorted by path.
func (s *Store) Assets(pack string) ([]model.Asset, error) {
	rows, err := s.db.Query(`SELECT id, locator, pack, path, kind, size, crc32 FROM assets WHERE pack = ? ORDER BY path`, pack)
	if err != nil {
		return nil, fmt.Errorf("list assets of %s: %w", pack, err)
	}
	defer rows.Close()
	var out []model.Asset
	for rows.Next() {
		var a model.Asset
		var kind string
		var crc sql.NullInt64
		if err := rows.Scan(&a.ID, &a.Locator, &a.Pack, &a.Path, &kind, &a.Size, &crc); err != nil {
			return nil, fmt.Errorf("list assets of %s: %w", pack, err)
		}
		a.Kind = model.Kind(kind)
		a.CRC32, a.HasCRC32 = uint32(crc.Int64), crc.Valid
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list assets of %s: %w", pack, err)
	}
	return out, nil
}
