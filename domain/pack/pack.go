// Package pack holds the pure rules about packs: what a pack is under a root.
// It imports only the stdlib and domain, and sees a root as an fs.FS.
package pack

import (
	"fmt"
	"io/fs"
	"path"
	"sort"
	"strings"

	"burk/domain/model"
)

// Find returns the packs under root, whose files fsys holds, sorted by key.
// every zip at any depth is a pack; every top-level folder is a pack of its
// files minus its zips; the files directly in the root form the loose pack.
// a folder or a root with no file but zips has no pack of its own.
func Find(root model.Root, fsys fs.FS) ([]model.Pack, error) {
	var zips []model.Pack
	sizes := map[string]int64{} // top-level folder ("" for the root) → bytes of its non-zip files
	var order []string
	err := fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !d.Type().IsRegular() {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		if IsZip(p) {
			zips = append(zips, model.Pack{
				Key:  root.Name + "/" + p,
				Name: ZipName(p),
				Kind: model.PackZip,
				Path: p,
				Size: info.Size(),
			})
			return nil
		}
		top, _, nested := strings.Cut(p, "/")
		if !nested {
			top = ""
		}
		if _, ok := sizes[top]; !ok {
			order = append(order, top)
		}
		sizes[top] += info.Size()
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("find packs in %s: %w", root.Path, err)
	}
	packs := zips
	for _, top := range order {
		if top == "" {
			packs = append(packs, model.Pack{Key: root.Name, Name: root.Name, Kind: model.PackLoose, Size: sizes[top]})
			continue
		}
		packs = append(packs, model.Pack{Key: root.Name + "/" + top, Name: top, Kind: model.PackFolder, Path: top, Size: sizes[top]})
	}
	sort.Slice(packs, func(i, j int) bool { return packs[i].Key < packs[j].Key })
	return packs, nil
}

// IsZip says whether the file at p is a zip, whatever the case of .zip.
func IsZip(p string) bool {
	return strings.EqualFold(path.Ext(p), ".zip")
}

// ZipName is the name of the zip pack at p: its basename without .zip.
func ZipName(p string) string {
	return strings.TrimSuffix(path.Base(p), path.Ext(p))
}
