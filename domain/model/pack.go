package model

import (
	"fmt"
	"path"
)

// Root is a folder burk scans for packs. its name is its folder's name, and
// must be unique among the roots.
type Root struct {
	Name string
	Path string // absolute, as the os spells it
}

// NewRoots names each root after its folder, refusing two roots with the same
// name: a pack key starts with its root's name, so two would collide.
func NewRoots(paths []string) ([]Root, error) {
	var roots []Root
	seen := map[string]string{}
	for _, p := range paths {
		p = path.Clean(p)
		name := path.Base(p)
		if other, ok := seen[name]; ok {
			return nil, fmt.Errorf("roots %s and %s are both named %q: a root's folder name must be unique, rename or drop one", other, p, name)
		}
		seen[name] = p
		roots = append(roots, Root{Name: name, Path: p})
	}
	return roots, nil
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
	// Assets is how many assets the pack holds itself, as the index read
	// them: a zip nested in it counts its own. a refresh writes the count
	// from the assets it is given, never from this field.
	Assets int
	// Error says why the pack could not be read; "" when it was. an
	// unreadable pack holds no assets (decisions/0029).
	Error string
}

// PackInfo is what burk knows of a pack: the pack, its assets, how many of
// them are of each kind, and its licence.
type PackInfo struct {
	Pack
	// Assets is always Pack.Assets, the one stored count, copied when the
	// info is built: it is a fact of burk info that its renderers read here.
	Assets     int
	Kinds      map[Kind]int
	Tags       []string // the owner's words for the pack itself, sorted
	Licence    *Licence // the owner's confirmation; nil when there is none
	Candidates []string // the files that may be its licence, best first
}

// SampleCount is how many of its own assets a PackRow shows at most.
const SampleCount = 4

// PackRow is a pack as a list of packs shows it: the pack, how many of its
// assets are of each kind, its licence, and a few of its own assets.
type PackRow struct {
	Pack
	Kinds   map[Kind]int
	Licence *Licence // the owner's confirmation; nil when there is none
	Samples []Asset  // at most SampleCount, images first, then by path
}

// Licence is the owner's confirmation of a pack's licence: the file inside
// the pack that holds it, or none, and an optional label.
type Licence struct {
	File  string // slash-separated, inside the pack; "" when it has none
	Label string // CC0, itch.io personal + commercial; "" when not given
}
