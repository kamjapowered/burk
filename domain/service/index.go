package service

import (
	"fmt"
	"io/fs"
	"strings"

	"burk/domain/model"
	"burk/domain/pack"
	"burk/domain/port"
)

// Index lists every pack under the roots, nested zips included, into the
// index.
type Index struct {
	open  port.Opener
	index port.Index
}

// NewIndex returns the index use case over open and index.
func NewIndex(open port.Opener, index port.Index) *Index {
	return &Index{open: open, index: index}
}

// Indexed is what a run did: the packs and assets the index holds after it,
// and the keys of the packs it added, indexed again and removed, each sorted.
type Indexed struct {
	Packs   int
	Assets  int
	New     []string
	Changed []string
	Removed []string
}

// Run indexes every pack under roots. a zip inside a zip is a pack of its
// own, not an asset of its parent, as a zip inside a folder is. archives that
// are not zips are listed, never opened.
func (x *Index) Run(roots []model.Root) (Indexed, error) {
	var done Indexed
	err := eachRoot(x.open, roots, func(_ model.Root, fsys port.FS, packs []model.Pack) error {
		for _, p := range packs {
			var err error
			switch p.Kind {
			case model.PackZip:
				err = x.zip(fsys, p.Path, p, &done)
			case model.PackFolder:
				err = x.files(fsys, p, p.Path, true, &done)
			case model.PackLoose:
				err = x.files(fsys, p, ".", false, &done)
			}
			if err != nil {
				return err
			}
		}
		return nil
	})
	return done, err
}

// files writes p, whose files are those under dir in fsys, minus zips:
// all the way down when deep, else only those directly in dir.
func (x *Index) files(fsys fs.FS, p model.Pack, dir string, deep bool, done *Indexed) error {
	var assets []model.Asset
	err := fs.WalkDir(fsys, dir, func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if name != dir && !deep {
				return fs.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() || pack.IsZip(name) {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		inside := strings.TrimPrefix(name, dir+"/")
		assets = append(assets, model.NewAsset(p.Key, inside, info.Size()))
		return nil
	})
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	return x.write(p, assets, done)
}

// zip writes the zip p, called name in fsys, then each zip it holds as a
// pack of its own.
func (x *Index) zip(fsys fs.FS, name string, p model.Pack, done *Indexed) error {
	z, err := x.open.OpenZip(fsys, name)
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	defer z.Close()
	entries, err := z.Entries()
	if err != nil {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	var assets []model.Asset
	var nested []port.Entry
	for _, e := range entries {
		if pack.IsZip(e.Path) {
			nested = append(nested, e)
			continue
		}
		a := model.NewAsset(p.Key, e.Path, e.Size)
		a.CRC32, a.HasCRC32 = e.CRC32, true
		assets = append(assets, a)
	}
	if err := x.write(p, assets, done); err != nil {
		return err
	}
	for _, e := range nested {
		inner := model.Pack{
			Key:  p.Key + "!/" + e.Path,
			Name: pack.ZipName(e.Path),
			Kind: model.PackZip,
			Path: p.Path + "!/" + e.Path,
			Size: e.Size,
		}
		if err := x.zip(z, e.Path, inner, done); err != nil {
			return err
		}
	}
	return nil
}

func (x *Index) write(p model.Pack, assets []model.Asset, done *Indexed) error {
	if err := x.index.ReplacePack(p, assets); err != nil {
		return err
	}
	done.Packs++
	done.Assets += len(assets)
	return nil
}
