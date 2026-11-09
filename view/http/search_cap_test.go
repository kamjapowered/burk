package http_test

import (
	"fmt"
	"net/http"
	"path/filepath"
	"testing"
	"testing/fstest"

	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// TestSearchLimitCap: /api/search answers at most 2,000 hits a page, the
// grid's largest fetch; a larger limit is clamped, never refused. the cli
// keeps no cap.
func TestSearchLimitCap(t *testing.T) {
	const files = 2010
	root := filepath.Join(t.TempDir(), "assets")
	many := make([]testkit.File, files)
	for i := range many {
		many[i] = testkit.File{Path: fmt.Sprintf("notes/note_%04d.txt", i), Data: []byte("n")}
	}
	testkit.WriteZip(t, filepath.Join(root, "notes.zip"), many...)
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	x := service.NewIndex(packfs.Opener{}, st)
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	h := httpview.NewHandler(x, roots, fstest.MapFS{})

	cases := []struct {
		name  string
		limit string
		hits  int
	}{
		{"a_limit_under_the_cap_is_kept", "1999", 1999},
		{"a_limit_at_the_cap_is_kept", "2000", 2000},
		{"a_larger_limit_is_clamped_to_2000", "2001", 2000},
		{"a_huge_limit_is_clamped_too", "1000000000", 2000},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := get(t, h, "/api/search?q=note&limit="+c.limit)
			if w.Code != http.StatusOK {
				t.Fatalf("limit=%s: status %d: %s, want 200", c.limit, w.Code, w.Body)
			}
			page := searchOf(t, w)
			if len(page.Hits) != c.hits || page.Total != files || page.Next == "" {
				t.Errorf("limit=%s: %d hits of %d, next %q, want %d of %d and a next", c.limit, len(page.Hits), page.Total, page.Next, c.hits, files)
			}
		})
	}
}
