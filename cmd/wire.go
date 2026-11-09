package cmd

import (
	"errors"
	"fmt"
	"os"

	"burk/adapter/packfs"
	"burk/domain/model"
	"burk/domain/pack"
)

// findPacks opens each root with packfs and returns its packs, root by root.
// a root must be a folder: a zip given as a root would turn its inside into
// folder packs.
func findPacks(roots []model.Root) ([]model.Pack, error) {
	var packs []model.Pack
	for _, r := range roots {
		info, err := os.Stat(r.Path)
		if err != nil {
			return nil, fmt.Errorf("root %s: %w: fix config.json or --root", r.Path, err)
		}
		if !info.IsDir() {
			return nil, fmt.Errorf("root %s is not a folder: a root holds packs, fix config.json or --root", r.Path)
		}
		fsys, err := packfs.Open(r.Path)
		if err != nil {
			return nil, fmt.Errorf("root %s: %w: fix config.json or --root", r.Path, err)
		}
		found, err := pack.Find(r, fsys)
		if cerr := fsys.Close(); cerr != nil {
			err = errors.Join(err, fmt.Errorf("close root %s: %w", r.Path, cerr))
		}
		if err != nil {
			return nil, err
		}
		packs = append(packs, found...)
	}
	return packs, nil
}
