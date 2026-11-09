// Package packfs opens packs, folders and zips, as fs.FS. It is the only
// package that imports archive/zip.
package packfs

import (
	"archive/zip"
	"fmt"
	"io"
	"io/fs"
	"os"
)

// FS is an opened pack. Close releases it.
type FS interface {
	fs.FS
	io.Closer
}

// Open opens the folder or the zip at path, an absolute path.
func Open(path string) (FS, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, fmt.Errorf("open pack: %w", err)
	}
	if info.IsDir() {
		return folder{os.DirFS(path)}, nil
	}
	z, err := zip.OpenReader(path)
	if err != nil {
		return nil, fmt.Errorf("open pack %s: %w", path, err)
	}
	return z, nil
}

// folder is a folder as an FS: it holds nothing open, so Close does nothing.
type folder struct{ fs.FS }

func (folder) Close() error { return nil }
