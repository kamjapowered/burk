package store

import (
	"fmt"
	"os"
	"syscall"

	"burk/domain/port"
)

// LockRefresh prevents an incremental scan from writing packs with the old
// filter after another process has committed a rebuild with the new one.
func (s *Store) LockRefresh() (func() error, error) {
	path := s.path + ".lock"
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, fmt.Errorf("lock index refresh %s: %w", path, err)
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, fmt.Errorf("lock index refresh %s: %w", path, err)
	}
	return f.Close, nil
}

// Rebuild commits the new collection and its filter together. Until it
// commits, readers keep the previous complete collection.
func (s *Store) Rebuild(packs []port.Stamped, hideDotfiles bool) error {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("rebuild the index: %w", err)
	}
	defer tx.Rollback()
	for _, q := range []string{
		`INSERT INTO assets_fts (assets_fts) VALUES ('delete-all')`,
		`DELETE FROM asset_tags`,
		`DELETE FROM pack_tags`,
		`DELETE FROM pack_kinds`,
		`DELETE FROM assets`,
		`DELETE FROM packs`,
	} {
		if _, err := tx.Exec(q); err != nil {
			return fmt.Errorf("rebuild the index: %w", err)
		}
	}
	for _, p := range packs {
		if err := replacePack(tx, p); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`UPDATE index_settings SET hide_dotfiles = ?`, hideDotfiles); err != nil {
		return fmt.Errorf("record the indexing settings: %w", err)
	}
	if err := bumpGeneration(tx); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit the rebuilt index: %w", err)
	}
	return nil
}
