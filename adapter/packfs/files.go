package packfs

import (
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"

	"burk/domain/pack"
	"burk/domain/port"
)

// DiskFiles lists every file of the folder or the zip at path, those of the
// zips in it included, each as <inner.zip>!/<path>. it needs no index and
// writes nothing.
func DiskFiles(diskPath string) ([]port.Entry, error) {
	info, err := os.Stat(diskPath)
	if err != nil {
		return nil, fmt.Errorf("list %s: %w", diskPath, err)
	}
	if !info.IsDir() {
		return ZipFiles(diskPath)
	}
	fsys := os.DirFS(diskPath)
	var out []port.Entry
	err = fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		// what is not a regular file is not part of a pack, as in the index.
		if err != nil || !d.Type().IsRegular() {
			return err
		}
		return addFile(fsys, name, &out)
	})
	if err != nil {
		return nil, fmt.Errorf("list %s: %w", diskPath, err)
	}
	return out, nil
}

// FolderFiles is DiskFiles for the files called names in dir alone: a folder
// pack holds only part of its folder.
func FolderFiles(dir string, names []string) ([]port.Entry, error) {
	fsys := os.DirFS(dir)
	var out []port.Entry
	for _, name := range names {
		if err := addFile(fsys, name, &out); err != nil {
			return nil, fmt.Errorf("list %s: %w", dir, err)
		}
	}
	return out, nil
}

// ZipFiles lists the files of the zip at diskPath, or of the zip nested in it
// that inner leads to, one name per level.
func ZipFiles(diskPath string, inner ...string) (out []port.Entry, err error) {
	var fsys fs.FS = os.DirFS(filepath.Dir(diskPath))
	var z port.Zip
	for _, name := range append([]string{filepath.Base(diskPath)}, inner...) {
		if z, err = (Opener{}).OpenZip(fsys, name); err != nil {
			return nil, fmt.Errorf("list %s: %w", diskPath, err)
		}
		defer z.Close()
		fsys = z
	}
	if err := addZip(z, "", &out); err != nil {
		return nil, fmt.Errorf("list %s: %w", diskPath, err)
	}
	return out, nil
}

// addZip appends the files of z, their paths after prefix.
func addZip(z port.Zip, prefix string, out *[]port.Entry) error {
	entries, err := z.Entries()
	if err != nil {
		return err
	}
	for _, e := range entries {
		if pack.IsZip(e.Path) {
			opened, err := addNested(z, e.Path, prefix+e.Path+"!/", out)
			if err != nil {
				return err
			}
			if opened {
				continue
			}
		}
		e.Path = prefix + e.Path
		*out = append(*out, e)
	}
	return nil
}

// addNested appends the files of the zip called name in fsys. it says false,
// appending nothing, for a zip that holds no file or cannot be read: the
// caller then compares it as one file, so that adding or removing an empty zip
// shows, and one broken zip does not stop a comparison.
func addNested(fsys fs.FS, name, prefix string, out *[]port.Entry) (bool, error) {
	z, err := (Opener{}).OpenZip(fsys, name)
	var bad *port.BadZip
	if errors.As(err, &bad) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	defer z.Close()
	before := len(*out)
	err = addZip(z, prefix, out)
	return len(*out) > before, err
}

// addFile appends the loose file called name in fsys, or what it holds when
// it is a zip, reading it for its size and crc32.
func addFile(fsys fs.FS, name string, out *[]port.Entry) error {
	if pack.IsZip(path.Base(name)) {
		opened, err := addNested(fsys, name, name+"!/", out)
		if err != nil || opened {
			return err
		}
	}
	f, err := fsys.Open(name)
	if err != nil {
		return err
	}
	defer f.Close()
	h := crc32.NewIEEE()
	size, err := io.Copy(h, f)
	if err != nil {
		return fmt.Errorf("read %s: %w", name, err)
	}
	*out = append(*out, port.Entry{Path: name, Size: size, CRC32: h.Sum32()})
	return nil
}
