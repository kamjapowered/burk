package model

import (
	"fmt"
	"io/fs"
	"strings"
)

// Manifest is a game's burk.json: every file burk exported into the game's
// assets folder, and where it came from (decisions/0006). it holds pack keys
// and paths, which make locators, never ids (decisions/0003).
type Manifest struct {
	Files []ManifestFile
}

// ManifestFile is one exported file.
type ManifestFile struct {
	File    string   // slash-separated, inside the game's assets folder
	Pack    string   // the pack's key
	Path    string   // slash-separated, inside the pack
	CRC32   uint32   // of the file as exported
	Size    int64    // bytes
	Licence *Licence // the pack's confirmed licence; nil when not confirmed
	Trimmed bool     // its silence was cut on export
}

// FileSum is what a file holds, as export compares it: its size and crc32.
type FileSum struct {
	Size  int64
	CRC32 uint32
}

// reservedFiles are the files in a game's assets folder that are never an
// exported file: burk's own two, and the owner's LICENSE.md (decisions/0006).
var reservedFiles = []string{"burk.json", "burk.md", "LICENSE.md"}

// CheckFile refuses a manifest or export file, or a folder in assets, that
// could leave the game's assets folder or take the place of one of its
// reserved files: it must be a valid fs path, no "." or ".." in it, and its
// first element not burk.json, burk.md or LICENSE.md in any case, so none of
// them is replaced by a file or by a folder. a nul byte is refused: no
// file system takes it.
func CheckFile(file string) error {
	if !fs.ValidPath(file) || file == "." || strings.ContainsRune(file, 0) {
		return fmt.Errorf("%q is not a path inside the game's assets folder", file)
	}
	first, _, _ := strings.Cut(file, "/")
	for _, r := range reservedFiles {
		if strings.EqualFold(first, r) {
			return fmt.Errorf("%q would take the place of the game's %s", file, r)
		}
	}
	return nil
}
