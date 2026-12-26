package service

import (
	"cmp"
	"fmt"
	"slices"

	"burk/domain/model"
	"burk/domain/port"
)

// Diff compares the files of an old pack and a new one by path, size and
// crc32. of a path listed twice the first counts, as it is the one read.
func Diff(old, new []port.Entry) (model.PackDiff, error) {
	before, after := byPath(old), byPath(new)
	var d model.PackDiff
	for p, o := range before {
		n, ok := after[p]
		switch {
		case !ok:
			d.Removed = append(d.Removed, model.DiffFile{Path: p, Size: o.Size})
		case n.Size != o.Size || n.CRC32 != o.CRC32:
			d.Changed = append(d.Changed, model.ChangedFile{Path: p, OldSize: o.Size, NewSize: n.Size})
		default:
			d.Unchanged++
		}
	}
	for p, n := range after {
		if _, ok := before[p]; !ok {
			d.Added = append(d.Added, model.DiffFile{Path: p, Size: n.Size})
		}
	}
	file := func(a, b model.DiffFile) int { return cmp.Compare(a.Path, b.Path) }
	slices.SortFunc(d.Added, file)
	slices.SortFunc(d.Removed, file)
	slices.SortFunc(d.Changed, func(a, b model.ChangedFile) int { return cmp.Compare(a.Path, b.Path) })
	return d, nil
}

func byPath(entries []port.Entry) map[string]port.Entry {
	m := make(map[string]port.Entry, len(entries))
	for _, e := range entries {
		if _, dup := m[e.Path]; !dup {
			m[e.Path] = e
		}
	}
	return m
}

// DiffPack returns the indexed pack whose key or name is nameOrKey, to be
// compared, and for a folder or the loose pack the files it holds: its folder
// also holds zips that are packs of their own. a zip is listed whole from
// disk, so it has no paths here.
func (x *Index) DiffPack(nameOrKey string) (model.Pack, []string, error) {
	p, ok, err := x.findPack(nameOrKey)
	if err != nil {
		return model.Pack{}, nil, err
	}
	if !ok {
		return model.Pack{}, nil, fmt.Errorf("%q is neither a zip or folder on disk nor a pack: check the path, or run burk packs to list the packs", nameOrKey)
	}
	if p.Kind == model.PackZip {
		return p, nil, nil
	}
	paths, err := x.index.Paths(p.Key)
	return p, paths, err
}
