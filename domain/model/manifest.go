package model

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
}

// FileSum is what a file holds, as export compares it: its size and crc32.
type FileSum struct {
	Size  int64
	CRC32 uint32
}
