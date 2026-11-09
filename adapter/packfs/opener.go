package packfs

import (
	"errors"
	"io/fs"

	"burk/domain/port"
)

// Opener opens roots and zips, nested ones from memory.
type Opener struct{}

var _ port.Opener = Opener{}

// OpenRoot opens the folder at path, absolute.
func (Opener) OpenRoot(path string) (port.FS, error) {
	return nil, errors.New("todo")
}

// OpenZip opens the zip called name inside fsys.
func (Opener) OpenZip(fsys fs.FS, name string) (port.Zip, error) {
	return nil, errors.New("todo")
}
