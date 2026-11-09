package packfs

import (
	"errors"

	"burk/domain/port"
)

// LRU keeps decompressed entries within a budget of bytes, dropping the
// least recently used first. it is safe for concurrent use.
type LRU struct{}

var _ port.Cache = (*LRU)(nil)

// NewLRU returns an empty cache that keeps at most maxBytes.
func NewLRU(maxBytes int64) *LRU {
	return &LRU{}
}

// Get returns the bytes kept under key, or else calls load and keeps them.
func (c *LRU) Get(key string, load func() ([]byte, error)) ([]byte, error) {
	return nil, errors.New("todo")
}
