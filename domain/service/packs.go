// Package service holds burk's use cases. It imports only the stdlib and
// domain, and reaches the adapters through domain/port.
package service

import (
	"errors"
	"fmt"

	"burk/domain/model"
	"burk/domain/pack"
	"burk/domain/port"
)

// FindPacks returns the packs under roots, root by root, each root's sorted
// by key. zips inside zips are not opened: they are the index's to find.
func FindPacks(open port.Opener, roots []model.Root) ([]model.Pack, error) {
	var packs []model.Pack
	err := eachRoot(open, roots, func(r model.Root, _ port.FS, found []model.Pack) error {
		packs = append(packs, found...)
		return nil
	})
	return packs, err
}

// eachRoot opens each root and calls fn with it and the packs it holds. a
// root must be a folder: a zip given as a root would turn its inside into
// folder packs.
func eachRoot(open port.Opener, roots []model.Root, fn func(model.Root, port.FS, []model.Pack) error) error {
	for _, r := range roots {
		fsys, err := open.OpenRoot(r.Path)
		if err != nil {
			return fmt.Errorf("%w: fix config.json or --root", err)
		}
		found, err := pack.Find(r, fsys)
		if err == nil {
			err = fn(r, fsys, found)
		}
		if cerr := fsys.Close(); cerr != nil {
			err = errors.Join(err, fmt.Errorf("close root %s: %w", r.Path, cerr))
		}
		if err != nil {
			return err
		}
	}
	return nil
}
