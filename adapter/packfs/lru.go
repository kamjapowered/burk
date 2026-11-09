package packfs

import (
	"container/list"
	"sync"

	"burk/domain/port"
)

// LRU keeps decompressed entries within a budget of bytes, dropping the
// least recently used first. it is safe for concurrent use, and gets of one
// missing key at once share one load.
type LRU struct {
	mu       sync.Mutex
	maxBytes int64
	used     int64
	order    *list.List // of *lruEntry, the most recently used first
	byKey    map[string]*list.Element
	loading  map[string]*load // the loads under way, by key
}

type lruEntry struct {
	key  string
	data []byte
}

// load is one load under way: done closes once data and err are set.
type load struct {
	done chan struct{}
	data []byte
	err  error
}

var _ port.Cache = (*LRU)(nil)

// NewLRU returns an empty cache that keeps at most maxBytes.
func NewLRU(maxBytes int64) *LRU {
	return &LRU{maxBytes: maxBytes, order: list.New(), byKey: map[string]*list.Element{}, loading: map[string]*load{}}
}

// Fits says whether an entry of size bytes would be kept.
func (c *LRU) Fits(size int64) bool {
	return size <= c.maxBytes
}

// Get returns the bytes kept under key, or else calls load and keeps them.
// load runs without the lock, so a slow read holds up only the gets of its
// own key, which wait for it instead of reading again.
func (c *LRU) Get(key string, fn func() ([]byte, error)) ([]byte, error) {
	c.mu.Lock()
	if el, ok := c.byKey[key]; ok {
		c.order.MoveToFront(el)
		c.mu.Unlock()
		return el.Value.(*lruEntry).data, nil
	}
	if l, ok := c.loading[key]; ok {
		c.mu.Unlock()
		<-l.done
		return l.data, l.err
	}
	l := &load{done: make(chan struct{})}
	c.loading[key] = l
	c.mu.Unlock()

	l.data, l.err = fn()
	c.mu.Lock()
	delete(c.loading, key)
	if l.err == nil {
		c.keep(key, l.data)
	}
	c.mu.Unlock()
	close(l.done)
	return l.data, l.err
}

// keep stores b under key and drops the least recently used past the
// budget; c.mu is held. an entry larger than the budget is not kept: it
// would empty the cache for itself alone.
func (c *LRU) keep(key string, b []byte) {
	size := int64(len(b))
	if !c.Fits(size) {
		return
	}
	c.byKey[key] = c.order.PushFront(&lruEntry{key: key, data: b})
	c.used += size
	for c.used > c.maxBytes {
		last := c.order.Back()
		e := last.Value.(*lruEntry)
		c.order.Remove(last)
		delete(c.byKey, e.key)
		c.used -= int64(len(e.data))
	}
}
