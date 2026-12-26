// Package pack holds the pure rules about packs: what a pack is under a root.
// It imports only the stdlib and domain, and sees a root as an fs.FS.
package pack

import (
	"fmt"
	"io/fs"
	"path"
	"sort"
	"strings"
	"time"

	"burk/domain/model"
)

// Found is a pack under a root and the stamps a refresh compares: a zip's
// file's mtime, or the files of a folder or of the loose pack.
type Found struct {
	model.Pack
	ModTime time.Time // a zip's; zero for a folder or the loose pack
	Files   []File    // a folder's or the loose pack's, minus zips, sorted by path
}

// File is a file of a folder or of the loose pack, as the root's stat says.
type File struct {
	Path    string // slash-separated, inside the pack
	Size    int64
	ModTime time.Time
}

// Find returns the packs under root, whose files fsys holds, sorted by key.
func Find(root model.Root, fsys fs.FS) ([]model.Pack, error) {
	found, err := Scan(root, fsys)
	if err != nil {
		return nil, err
	}
	packs := make([]model.Pack, len(found))
	for i, f := range found {
		packs[i] = f.Pack
	}
	return packs, nil
}

// Scan returns the packs under root, whose files fsys holds, sorted by key,
// with their stamps. every zip at any depth is a pack; every top-level folder
// is a pack of its files minus its zips; the files directly in the root form
// the loose pack. a folder or a root with no file but zips has no pack of its
// own.
func Scan(root model.Root, fsys fs.FS) ([]Found, error) {
	return ScanWith(root, fsys, Options{})
}

// ScanWith is Scan under o.
func ScanWith(root model.Root, fsys fs.FS, o Options) ([]Found, error) {
	var found []Found
	loose := map[string]*Found{} // top-level folder ("" for the root) → its pack
	var order []string
	err := fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if o.HideDotfiles && IsDotPath(p) {
			if d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if d.IsDir() || !d.Type().IsRegular() {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		if IsZip(p) {
			found = append(found, Found{
				Pack: model.Pack{
					Key:  root.Name + "/" + p,
					Name: ZipName(p),
					Kind: model.PackZip,
					Path: p,
					Size: info.Size(),
				},
				ModTime: info.ModTime(),
			})
			return nil
		}
		top, inside, nested := strings.Cut(p, "/")
		if !nested {
			top, inside = "", p
		}
		f, ok := loose[top]
		if !ok {
			f = &Found{Pack: model.Pack{Key: root.Name, Name: root.Name, Kind: model.PackLoose}}
			if top != "" {
				f.Pack = model.Pack{Key: root.Name + "/" + top, Name: top, Kind: model.PackFolder, Path: top}
			}
			loose[top] = f
			order = append(order, top)
		}
		f.Size += info.Size()
		f.Files = append(f.Files, File{Path: inside, Size: info.Size(), ModTime: info.ModTime()})
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("find packs in %s: %w", root.Path, err)
	}
	for _, top := range order {
		f := loose[top]
		sort.Slice(f.Files, func(i, j int) bool { return f.Files[i].Path < f.Files[j].Path })
		found = append(found, *f)
	}
	sort.Slice(found, func(i, j int) bool { return found[i].Key < found[j].Key })
	return found, nil
}

// Options are what a scan leaves out.
type Options struct {
	HideDotfiles bool // paths with dot-prefixed names or macOS metadata
}

// IsDotPath reports whether a path has a dot-prefixed or __MACOSX name. Zip paths may
// contain navigation segments, which are not names of hidden files.
func IsDotPath(p string) bool {
	for segment := range strings.SplitSeq(p, "/") {
		if segment == "__MACOSX" || len(segment) > 1 && segment[0] == '.' && segment != ".." {
			return true
		}
	}
	return false
}

// IsZip says whether the file at p is a zip, whatever the case of .zip.
func IsZip(p string) bool {
	return strings.EqualFold(path.Ext(p), ".zip")
}

// ZipName is the name of the zip pack at p: its basename without .zip.
func ZipName(p string) string {
	return strings.TrimSuffix(path.Base(p), path.Ext(p))
}
