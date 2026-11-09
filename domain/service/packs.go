// Package service holds burk's use cases. It imports only the stdlib and
// domain, and reaches the adapters through domain/port.
package service

import (
	"errors"
	"fmt"

	"burk/domain/model"
	"burk/domain/port"
)

// Packs returns every pack the index holds, nested zips included, sorted by
// key across the roots.
func (x *Index) Packs() ([]model.Pack, error) {
	return x.index.Packs()
}

// eachRoot opens each root and calls fn with it. a root must be a folder: a
// zip given as a root would turn its inside into folder packs.
func eachRoot(open port.Opener, roots []model.Root, fn func(model.Root, port.FS) error) error {
	for _, r := range roots {
		fsys, err := open.OpenRoot(r.Path)
		if err != nil {
			return fmt.Errorf("%w: fix config.json or --root", err)
		}
		err = fn(r, fsys)
		if cerr := fsys.Close(); cerr != nil {
			err = errors.Join(err, fmt.Errorf("close root %s: %w", r.Path, cerr))
		}
		if err != nil {
			return err
		}
	}
	return nil
}
