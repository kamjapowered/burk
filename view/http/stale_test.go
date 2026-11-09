package http_test

import (
	"fmt"
	"net/http"
	"path/filepath"
	"testing"
	"testing/fstest"

	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// TestStaleCursorRoute: a refresh that changes the packs between two pages
// moves every rank, so the page after answers 409, not a page that skips
// or repeats hits; a new first page pages on.
func TestStaleCursorRoute(t *testing.T) {
	root := filepath.Join(t.TempDir(), "assets")
	png := testkit.PNG(t, 4, 4)
	var doors []testkit.File
	for i := range 60 {
		doors = append(doors, testkit.File{Path: fmt.Sprintf("Doors/door_%02d.png", i), Data: png})
	}
	testkit.WriteZip(t, filepath.Join(root, "doors.zip"), doors...)
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatalf("open the index: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	x := service.NewIndex(packfs.Opener{}, st).WithProber(probe.Prober{})
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	static := fstest.MapFS{"index.html": {Data: []byte(indexMarker)}, "app.js": {Data: []byte(appMarker)}, "style.css": {Data: []byte(styleMarker)}}
	h := httpview.NewHandler(x, roots, static)

	first := searchOf(t, get(t, h, "/api/search?q=door&limit=20"))
	if first.Total != 60 || first.Next == "" {
		t.Fatalf("first page: total %d, next %q, want 60 and a next", first.Total, first.Next)
	}
	// the page after again, nothing changed: still good.
	if w := get(t, h, "/api/search?q=door&limit=20&after="+first.Next); w.Code != http.StatusOK {
		t.Fatalf("the page after, nothing changed: status %d: %s", w.Code, w.Body)
	}

	more := []testkit.File{}
	for i := range 200 {
		more = append(more, testkit.File{Path: fmt.Sprintf("Walls/wall_%03d.png", i), Data: png})
	}
	for i := range 5 {
		more = append(more, testkit.File{Path: fmt.Sprintf("Doors/door_new_%d.png", i), Data: png})
	}
	testkit.WriteZip(t, filepath.Join(root, "more.zip"), more...)

	t.Run("the_page_after_a_changing_refresh_is_a_409", func(t *testing.T) {
		wantJSONError(t, get(t, h, "/api/search?q=door&limit=20&after="+first.Next), http.StatusConflict)
	})

	t.Run("a_new_first_page_pages_on", func(t *testing.T) {
		again := searchOf(t, get(t, h, "/api/search?q=door&limit=20"))
		if again.Total != 65 || again.Next == "" {
			t.Fatalf("a new first page: total %d, next %q, want 65 and a next", again.Total, again.Next)
		}
		next := searchOf(t, get(t, h, "/api/search?q=door&limit=20&after="+again.Next))
		if len(next.Hits) != 20 {
			t.Errorf("the page after it: %d hits, want 20", len(next.Hits))
		}
	})
}
