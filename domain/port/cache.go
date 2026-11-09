package port

// Cache keeps decompressed entries in memory, by key, within a budget of
// bytes: a deflated entry cannot be read from the middle, so it is read
// whole once and served from here.
type Cache interface {
	// Get returns the bytes kept under key, or else calls load, keeps what
	// it returns and returns it. a load error is returned and nothing is
	// kept. gets of one key at once share one load.
	Get(key string, load func() ([]byte, error)) ([]byte, error)
	// Fits says whether an entry of size bytes would be kept: one that
	// would not is never read whole.
	Fits(size int64) bool
}
