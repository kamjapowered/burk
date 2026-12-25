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

// PackRows returns every pack as a list of packs shows it, sorted by key.
// without WithLicences, none has a licence.
func (x *Index) PackRows() ([]model.PackRow, error) {
	packs, err := x.index.Packs()
	if err != nil {
		return nil, err
	}
	var licences map[string]model.Licence
	if x.licences != nil {
		if licences, err = x.licences.Read(); err != nil {
			return nil, err
		}
	}
	rows := make([]model.PackRow, 0, len(packs))
	for _, p := range packs {
		row := model.PackRow{Pack: p}
		if row.Kinds, err = x.index.KindCounts(p.Key); err != nil {
			return nil, err
		}
		if row.Samples, err = x.index.Samples(p.Key, model.SampleCount); err != nil {
			return nil, err
		}
		if l, ok := licences[p.Key]; ok {
			row.Licence = &l
		}
		rows = append(rows, row)
	}
	return rows, nil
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
