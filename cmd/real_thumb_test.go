package cmd

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"

	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	httpview "burk/view/http"
	"burk/view/ui"
)

// TestRealThumbs is the brief's first screen: the first 100 image hits of
// BURK_REAL_THUMB_TERM in the pack BURK_REAL_THUMB_PACK (a kenney pack),
// fetched through /thumb as the browser does, 6 at a time, on a cold thumb
// cache and an empty raw cache, all within a second. just real sets
// BURK_REAL_INDEX (an index of the real collection, roots BURK_REAL_ROOT)
// and the two; nothing is written outside the test's temp dir.
func TestRealThumbs(t *testing.T) {
	path, root := os.Getenv("BURK_REAL_INDEX"), os.Getenv("BURK_REAL_ROOT")
	pack, term := os.Getenv("BURK_REAL_THUMB_PACK"), os.Getenv("BURK_REAL_THUMB_TERM")
	if path == "" || root == "" || pack == "" || term == "" {
		t.Skip("BURK_REAL_INDEX, BURK_REAL_ROOT, BURK_REAL_THUMB_PACK and BURK_REAL_THUMB_TERM are not all set: just real sets them")
	}
	st, err := store.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	x := newIndexService(st).WithCache(newRawCache()).WithThumbs(newThumbs(t.TempDir()))
	q, err := service.NewQuery([]string{term}, "image", nil, 100)
	if err != nil {
		t.Fatal(err)
	}
	page, err := x.Search(q, pack)
	if err != nil {
		t.Fatalf("search %s in %s: %v", term, pack, err)
	}
	if len(page.Hits) < min(100, page.Total) || len(page.Hits) == 0 {
		t.Fatalf("search %s in %s: %d image hits of %d, want a screen of them", term, pack, len(page.Hits), page.Total)
	}
	srv := httptest.NewServer(httpview.NewHandler(x, roots, ui.Files()))
	defer srv.Close()

	const budget, parallel = time.Second, 6
	ids := make(chan string)
	var mu sync.Mutex
	statuses := map[int]int{}
	var wg sync.WaitGroup
	start := time.Now()
	for range parallel {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for id := range ids {
				res, err := http.Get(srv.URL + "/thumb/" + id)
				if err != nil {
					t.Errorf("GET /thumb/%s: %v", id, err)
					continue
				}
				io.Copy(io.Discard, res.Body)
				res.Body.Close()
				mu.Lock()
				statuses[res.StatusCode]++
				mu.Unlock()
			}
		}()
	}
	for _, h := range page.Hits {
		ids <- h.ID
	}
	close(ids)
	wg.Wait()
	took := time.Since(start)
	t.Logf("first screen of %s in %s: %d thumbs in %s, statuses %v", term, pack, len(page.Hits), took, statuses)
	if statuses[http.StatusOK] == 0 || statuses[http.StatusInternalServerError] > 0 {
		t.Errorf("statuses %v: want 200s and no 500", statuses)
	}
	if took > budget {
		t.Errorf("the first screen took %s, want at most %s", took, budget)
	}
}
