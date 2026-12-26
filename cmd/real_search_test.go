package cmd

import (
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"burk/adapter/store"
	"burk/domain/service"
)

// TestRealSearch runs the searches BURK_REAL_SEARCHES lists, "term=hits"
// separated by spaces, through the search use case on the index
// BURK_REAL_INDEX names: just real sets both, on an index of the real
// collection. an empty term, "=hits", is burk search with no terms: every
// asset. it wants at least hits for each, and times the search alone, best
// of five: a whole command also refreshes, which has its own budget.
func TestRealSearch(t *testing.T) {
	path := os.Getenv("BURK_REAL_INDEX")
	if path == "" {
		t.Skip("BURK_REAL_INDEX is not set: just real sets it")
	}
	searches := strings.Fields(os.Getenv("BURK_REAL_SEARCHES"))
	if len(searches) == 0 {
		t.Fatal("BURK_REAL_SEARCHES is empty, want term=hits pairs")
	}
	st, err := store.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	x := newIndexService(st)
	const budget = 5 * time.Millisecond
	for _, s := range searches {
		term, hits, _ := strings.Cut(s, "=")
		want, err := strconv.Atoi(hits)
		if err != nil {
			t.Fatalf("BURK_REAL_SEARCHES: %q is not term=hits", s)
		}
		q, err := service.NewQuery([]string{term}, "", nil, 50)
		if err != nil {
			t.Fatal(err)
		}
		name := term
		if name == "" {
			name = "(no terms)"
		}
		best := time.Hour
		total := 0
		for range 5 {
			start := time.Now()
			page, err := x.Search(q, "")
			if err != nil {
				t.Fatalf("search %s: %v", name, err)
			}
			best = min(best, time.Since(start))
			total = page.Total
		}
		t.Logf("search %s: %d hits in %s", name, total, best)
		if total < want {
			t.Errorf("search %s: %d hits, want at least %d", name, total, want)
		}
		if best > budget {
			t.Errorf("search %s: %s, want at most %s", name, best, budget)
		}
	}
}
