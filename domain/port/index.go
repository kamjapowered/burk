package port

import (
	"time"

	"burk/domain/model"
)

// Index is the store of packs and their assets, and of the stamps a refresh
// compares: a file's size and mtime.
type Index interface {
	// LockRefresh serializes refreshes of the same index, including their scans.
	LockRefresh() (unlock func() error, err error)
	// Rebuild replaces the entire index and its filtering state in one transaction.
	Rebuild(packs []Stamped, hideDotfiles bool) error
	// ReplaceStamped replaces the pack's row, its stamps and all its assets,
	// in one transaction. an id already held by another locator fails it,
	// naming both.
	ReplaceStamped(s Stamped) error
	// RemovePacks removes the packs with keys and their assets, in one
	// transaction.
	RemovePacks(keys []string) error
	// Stamps returns every pack's key and stamp, and the files of the folders
	// and loose packs.
	Stamps() (Stored, error)
	// Packs returns every pack the index holds, sorted by key.
	Packs() ([]model.Pack, error)
	// Search returns the assets matching q, sorted by fts rank then path, or
	// with no word and no tag every asset by pack key then path, at most
	// q.Limit, and how many matched in all.
	Search(q model.Query) (model.Page, error)
	// Asset returns the asset with id; false when the index holds none.
	Asset(id string) (model.Asset, bool, error)
	// Paths returns the paths of the files the pack with key holds, sorted.
	// a zip nested in it holds its own.
	Paths(key string) ([]string, error)
	// KindCounts returns how many assets of each kind the pack with key
	// holds. a kind it holds none of is absent.
	KindCounts(key string) (map[model.Kind]int, error)
	// Samples returns at most n assets of the pack with key, its images
	// first, each part by path. a zip nested in it holds its own.
	Samples(key string, n int) ([]model.Asset, error)
	// Counts returns how many packs and assets the index holds.
	Counts() (packs, assets int, err error)
	// TagFingerprints returns every pack's key and the fingerprint of the
	// tags its search terms hold: "" for none.
	TagFingerprints() (map[string]string, error)
	// Retag rewrites the search terms of the pack with t.Key with t's tags,
	// and records t.Fingerprint, in one transaction.
	Retag(t PackTags) error
}

// PackTags are the owner's tags that apply to a pack's assets, as the index
// holds them in its search terms.
type PackTags struct {
	Key         string
	Fingerprint string              // of every entry of tags.json that applies; "" for none
	Pack        []string            // every asset's: the pack's own and those of the packs it is nested in
	Assets      map[string][]string // an asset's own, by locator
}

// Stamped is a pack on disk as a refresh writes it.
type Stamped struct {
	Pack     model.Pack
	ModTime  time.Time // a zip's; zero for a folder or the loose pack
	Assets   []model.Asset
	ModTimes []time.Time // a folder's or the loose pack's: Assets[i]'s mtime
	Tags     PackTags    // the owner's tags its search terms are written with
}

// Stored is what the index holds of the last refresh.
type Stored struct {
	HideDotfiles bool
	Packs        map[string]Stamp                 // every pack by key; a nested zip's mtime is zero
	Files        map[string]map[string]StoredFile // folder and loose packs by key, their files by path
}

// Stamp is what a refresh compares to tell a file changed.
type Stamp struct {
	Size    int64
	ModTime time.Time
}

// StoredFile is a file of a folder or of the loose pack, as last indexed.
type StoredFile struct {
	Stamp
	CRC32    uint32
	HasCRC32 bool
	Meta     model.Meta // what the probe read; zero when it could not
}
