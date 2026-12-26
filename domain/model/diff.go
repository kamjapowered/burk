package model

// DiffFile is a file only one of two compared packs holds.
type DiffFile struct {
	Path string // slash-separated; inside a nested zip it is <inner.zip>!/<path>
	Size int64
}

// ChangedFile is a file both packs hold with another size or crc32.
type ChangedFile struct {
	Path    string
	OldSize int64
	NewSize int64
}

// PackDiff is what differs between an old pack and a new one, each list
// sorted by path, and how many files are the same.
type PackDiff struct {
	Added     []DiffFile
	Removed   []DiffFile
	Changed   []ChangedFile
	Unchanged int
}
