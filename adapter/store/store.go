// Package store is the index: sqlite with fts5, its schema one embedded
// schema.sql. It is the only package that imports database/sql and sqlite.
package store

import (
	"errors"

	_ "modernc.org/sqlite"

	"burk/domain/model"
	"burk/domain/port"
)

// Version is the schema's version, kept in PRAGMA user_version. a db with
// another version is deleted and rebuilt (decisions/0002).
const Version = 1

// Store is an open index.
type Store struct{}

var _ port.Index = (*Store)(nil)

// Open opens the index at path, creating it, or rebuilding it when its
// version is not Version.
func Open(path string) (*Store, error) {
	return nil, errors.New("todo")
}

// Close closes the index.
func (s *Store) Close() error {
	return errors.New("todo")
}

// ReplacePack replaces the pack's row and all its assets, in one transaction.
func (s *Store) ReplacePack(p model.Pack, assets []model.Asset) error {
	return errors.New("todo")
}

// Packs returns every pack, sorted by key.
func (s *Store) Packs() ([]model.Pack, error) {
	return nil, errors.New("todo")
}

// Assets returns the assets of the pack whose key is pack, sorted by path.
func (s *Store) Assets(pack string) ([]model.Asset, error) {
	return nil, errors.New("todo")
}
