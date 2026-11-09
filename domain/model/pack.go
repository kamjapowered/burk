package model

import "errors"

// Root is a folder burk scans for packs. its name is its folder's name, and
// must be unique among the roots.
type Root struct {
	Name string
	Path string // absolute, as the os spells it
}

// NewRoots names each root after its folder, refusing two roots with the same
// name.
func NewRoots(paths []string) ([]Root, error) {
	return nil, errors.New("todo")
}

// PackKind is how a pack is stored under its root.
type PackKind string

// The pack kinds: a zip at any depth, a top-level folder, or the loose files
// directly in a root.
const (
	PackZip    PackKind = "zip"
	PackFolder PackKind = "folder"
	PackLoose  PackKind = "loose"
)

// Pack is a set of assets under a root, identified by its key.
type Pack struct {
	Key  string // the root's name and the pack's path: assets/kevin-macleod
	Name string // for display and --pack: the basename without .zip
	Kind PackKind
	Path string // slash-separated, inside the root; "" for the loose pack
	Size int64  // bytes: the zip, or the files a folder or the loose pack holds
}
