package port

// Cache keeps decompressed entries in memory, by key, within a budget of
// bytes: a deflated entry cannot be read from the middle, so it is read
// whole once and served from here.
type Cache interface {
	// Get returns the bytes kept under key, or else calls load, keeps what
	// it returns and returns it. a load error is returned and nothing is
	// kept.
	Get(key string, load func() ([]byte, error)) ([]byte, error)
}
