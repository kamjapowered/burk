// Package store is the index: sqlite with fts5, its schema one embedded
// schema.sql. It is the only package that imports database/sql and sqlite.
package store

import (
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"strings"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"

	"burk/domain/port"
)

// Version is the schema's version, kept in PRAGMA user_version. a db with
// another version is rebuilt (decisions/0002).
const Version = 13

//go:embed schema.sql
var schema string

// Store is an open index.
type Store struct {
	db   *sql.DB
	path string
}

var _ port.Index = (*Store)(nil)

// Open opens the index at path, creating it, or rebuilding it when its
// version is not Version.
func Open(path string) (*Store, error) {
	db, err := connect(path)
	if err != nil {
		return nil, err
	}
	s := &Store{db: db, path: path}
	if err := s.build(false); err != nil {
		db.Close()
		return nil, fmt.Errorf("open index %s: %w", path, err)
	}
	return s, nil
}

// busyTimeout is how long a connection waits for another writer.
const busyTimeout = 5 * time.Second

// connect opens the db at path in wal, waiting up to busyTimeout for another
// writer, and taking the write lock when a transaction begins so that a wait
// happens there and not halfway through it.
func connect(path string) (*sql.DB, error) {
	dsn := fmt.Sprintf("file:%s?_pragma=busy_timeout(%d)&_pragma=synchronous(normal)&_txlock=immediate", path, busyTimeout.Milliseconds())
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open index %s: %w", path, err)
	}
	if err := toWAL(db); err != nil {
		db.Close()
		return nil, fmt.Errorf("open index %s: %w", path, err)
	}
	return db, nil
}

// toWAL switches the db to wal, which the file then keeps. switching a new
// db takes a lock two first opens can both want, and sqlite answers busy at
// once there instead of waiting, so the switch is tried again until the busy
// timeout.
func toWAL(db *sql.DB) error {
	deadline := time.Now().Add(busyTimeout)
	for {
		var mode string
		err := db.QueryRow(`PRAGMA journal_mode = wal`).Scan(&mode)
		if err == nil && mode != "wal" {
			return fmt.Errorf("journal mode is %s, want wal", mode)
		}
		var e *sqlite.Error
		if err == nil || !errors.As(err, &e) || e.Code()&0xff != sqlite3.SQLITE_BUSY || time.Now().After(deadline) {
			return err
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// Close closes the index.
func (s *Store) Close() error {
	return s.db.Close()
}

// Clear empties the index: its tables dropped and made again.
func (s *Store) Clear() error {
	if err := s.build(true); err != nil {
		return fmt.Errorf("clear the index: %w", err)
	}
	return nil
}

// build makes the schema when the version is not Version, or always when
// force. the version is read again under the write lock, and the tables are
// dropped and made in the same transaction, so a store opened during another
// one's first build waits for it and keeps what it built.
func (s *Store) build(force bool) (err error) {
	if !force {
		var v int
		if err := s.db.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil {
			return err
		}
		if v == Version {
			return nil
		}
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			tx.Rollback()
		}
	}()
	if !force {
		var v int
		if err := tx.QueryRow(`PRAGMA user_version`).Scan(&v); err != nil {
			return err
		}
		if v == Version {
			return tx.Commit()
		}
	}
	if err := dropAll(tx); err != nil {
		return err
	}
	if _, err := tx.Exec(schema + fmt.Sprintf("\nPRAGMA user_version = %d;", Version)); err != nil {
		return fmt.Errorf("create the schema: %w", err)
	}
	// a rebuild starts where no cursor of the db before it can match.
	if _, err := tx.Exec(`INSERT INTO generation (n) VALUES (?)`, time.Now().UnixNano()); err != nil {
		return fmt.Errorf("create the schema: %w", err)
	}
	return tx.Commit()
}

// bumpGeneration moves the index to its next generation, in tx: every
// cursor of the one before goes stale.
func bumpGeneration(tx *sql.Tx) error {
	if _, err := tx.Exec(`UPDATE generation SET n = n + 1`); err != nil {
		return fmt.Errorf("bump the index's generation: %w", err)
	}
	return nil
}

// dropAll drops every table and view. virtual tables go first: dropping one
// drops its shadow tables, which cannot be dropped before it.
func dropAll(tx *sql.Tx) error {
	for _, virtual := range []bool{true, false} {
		rows, err := tx.Query(`SELECT type, name, coalesce(sql, '') FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'`)
		if err != nil {
			return fmt.Errorf("list the old tables: %w", err)
		}
		var drops []string
		for rows.Next() {
			var typ, name, ddl string
			if err := rows.Scan(&typ, &name, &ddl); err != nil {
				rows.Close()
				return fmt.Errorf("list the old tables: %w", err)
			}
			if strings.HasPrefix(strings.ToUpper(ddl), "CREATE VIRTUAL TABLE") == virtual {
				drops = append(drops, fmt.Sprintf(`DROP %s IF EXISTS "%s"`, strings.ToUpper(typ), strings.ReplaceAll(name, `"`, `""`)))
			}
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return fmt.Errorf("list the old tables: %w", err)
		}
		for _, q := range drops {
			if _, err := tx.Exec(q); err != nil {
				return fmt.Errorf("drop the old tables: %s: %w", q, err)
			}
		}
	}
	return nil
}
