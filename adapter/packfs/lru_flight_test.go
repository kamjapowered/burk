package packfs

import (
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// TestLRUFlight is the lru under a burst of one key: gets of a key being
// loaded wait for that load instead of reading the entry again.
func TestLRUFlight(t *testing.T) {
	t.Run("concurrent_gets_of_one_key_call_load_once", func(t *testing.T) {
		c := NewLRU(1 << 10)
		var loads atomic.Int64
		release := make(chan struct{})
		load := func() ([]byte, error) {
			loads.Add(1)
			<-release
			return []byte("door"), nil
		}
		const n = 16
		var wg sync.WaitGroup
		for range n {
			wg.Add(1)
			go func() {
				defer wg.Done()
				if b, err := c.Get("a", load); err != nil || string(b) != "door" {
					t.Errorf("Get(a) = %q, %v, want door", b, err)
				}
			}()
		}
		time.Sleep(50 * time.Millisecond) // let every get reach the load under way
		close(release)
		wg.Wait()
		if got := loads.Load(); got != 1 {
			t.Errorf("%d gets at once loaded %d times, want 1", n, got)
		}
	})

	t.Run("concurrent_gets_of_an_entry_over_the_budget_call_load_once", func(t *testing.T) {
		c := NewLRU(2)
		var loads atomic.Int64
		release := make(chan struct{})
		load := func() ([]byte, error) {
			loads.Add(1)
			<-release
			return []byte("door"), nil
		}
		var wg sync.WaitGroup
		for range 8 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				c.Get("big", load)
			}()
		}
		time.Sleep(50 * time.Millisecond)
		close(release)
		wg.Wait()
		if got := loads.Load(); got != 1 {
			t.Errorf("8 gets at once of an entry over the budget loaded %d times, want 1", got)
		}
	})

	t.Run("fits_is_the_budget", func(t *testing.T) {
		c := NewLRU(10)
		if !c.Fits(10) || c.Fits(11) {
			t.Errorf("NewLRU(10): Fits(10) %v, Fits(11) %v, want true, false", c.Fits(10), c.Fits(11))
		}
	})
}
