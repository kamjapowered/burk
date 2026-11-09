package packfs

import (
	"bytes"
	"errors"
	"fmt"
	"sync"
	"testing"
)

// loader counts the loads of each key, returning size bytes of key's first
// letter, or err.
type loader struct {
	mu    sync.Mutex
	loads map[string]int
}

func (l *loader) load(key string, size int) func() ([]byte, error) {
	return func() ([]byte, error) {
		l.mu.Lock()
		defer l.mu.Unlock()
		if l.loads == nil {
			l.loads = map[string]int{}
		}
		l.loads[key]++
		return bytes.Repeat([]byte{key[0]}, size), nil
	}
}

func (l *loader) count(key string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.loads[key]
}

// get fails unless c returns size bytes of key's first letter.
func get(t *testing.T, c *LRU, l *loader, key string, size int) {
	t.Helper()
	b, err := c.Get(key, l.load(key, size))
	if err != nil {
		t.Fatalf("Get(%s): %v", key, err)
	}
	if !bytes.Equal(b, bytes.Repeat([]byte{key[0]}, size)) {
		t.Fatalf("Get(%s) = %q, want %d bytes of %c", key, b, size, key[0])
	}
}

// TestLRU is the cache /raw reads decompressed entries through: within a
// budget of bytes, the least recently used dropped first.
func TestLRU(t *testing.T) {
	t.Run("a_second_get_does_not_load_again", func(t *testing.T) {
		c, l := NewLRU(100), &loader{}
		get(t, c, l, "a", 10)
		get(t, c, l, "a", 10)
		if n := l.count("a"); n != 1 {
			t.Errorf("a loaded %d times, want 1", n)
		}
	})

	t.Run("a_load_error_is_returned_and_nothing_kept", func(t *testing.T) {
		c, l := NewLRU(100), &loader{}
		boom := errors.New("boom")
		if _, err := c.Get("a", func() ([]byte, error) { return nil, boom }); !errors.Is(err, boom) {
			t.Fatalf("Get with a failing load: %v, want boom", err)
		}
		get(t, c, l, "a", 10)
		if n := l.count("a"); n != 1 {
			t.Errorf("after the failed load, a loaded %d times, want 1", n)
		}
	})

	t.Run("past_its_budget_it_drops_the_least_recently_used", func(t *testing.T) {
		c, l := NewLRU(10), &loader{}
		get(t, c, l, "a", 4)
		get(t, c, l, "b", 4)
		get(t, c, l, "a", 4) // a is now more recent than b
		get(t, c, l, "c", 4) // 12 bytes: b goes
		get(t, c, l, "a", 4)
		get(t, c, l, "c", 4)
		if l.count("a") != 1 || l.count("c") != 1 {
			t.Errorf("a loaded %d times, c %d, want each once: they were kept", l.count("a"), l.count("c"))
		}
		get(t, c, l, "b", 4)
		if n := l.count("b"); n != 2 {
			t.Errorf("b loaded %d times, want 2: the least recently used, it was dropped", n)
		}
	})

	t.Run("an_entry_over_the_budget_is_returned_but_not_kept", func(t *testing.T) {
		c, l := NewLRU(8), &loader{}
		get(t, c, l, "a", 4)
		get(t, c, l, "h", 9)
		get(t, c, l, "h", 9)
		get(t, c, l, "a", 4)
		if n := l.count("h"); n != 2 {
			t.Errorf("h, over the budget, loaded %d times, want 2: never kept", n)
		}
		if n := l.count("a"); n != 1 {
			t.Errorf("a loaded %d times, want 1: h must not push it out", n)
		}
	})

	t.Run("concurrent_gets_are_safe", func(t *testing.T) {
		c, l := NewLRU(64), &loader{}
		var wg sync.WaitGroup
		for i := range 16 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for j := range 50 {
					key := fmt.Sprintf("%c%d", 'a'+rune(i%4), j%8)
					b, err := c.Get(key, l.load(key, 4))
					if err != nil || len(b) != 4 || b[0] != key[0] {
						t.Errorf("Get(%s) = %q, %v", key, b, err)
						return
					}
				}
			}()
		}
		wg.Wait()
	})
}
