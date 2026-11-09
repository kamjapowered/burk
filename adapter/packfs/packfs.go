// Package packfs opens packs, folders and zips, as fs.FS. It is the only
// package that imports archive/zip.
package packfs

import (
	"errors"
	"io"
	"io/fs"
)

// FS is an opened pack. Close releases it.
type FS interface {
	fs.FS
	io.Closer
}

// Open opens the folder or the zip at path, an absolute path.
func Open(path string) (FS, error) {
	return nil, errors.New("todo")
}
