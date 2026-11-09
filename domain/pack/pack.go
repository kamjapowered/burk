// Package pack holds the pure rules about packs: what a pack is under a root.
// It imports only the stdlib and domain, and sees a root as an fs.FS.
package pack

import (
	"errors"
	"io/fs"

	"burk/domain/model"
)

// Find returns the packs under root, whose files fsys holds, sorted by key.
func Find(root model.Root, fsys fs.FS) ([]model.Pack, error) {
	return nil, errors.New("todo")
}
