package http_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"path/filepath"
	"slices"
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

// newPagedServed is a handler over a root whose 75 assets all match "cell":
//
//	assets/tiles.zip  Cells/cell_00.png … cell_39.png    40 images, alike: one rank
//	                  Deep/Under/Here/cell_00.wav … 14   15 sounds, a rank of their own
//	assets/sides.zip  Cells/cell_00.png … cell_19.png    20 images, tiles' paths again
//
// so hits tie on rank, and sides' tie with tiles' on path too.
func newPagedServed(t *testing.T) http.Handler {
	t.Helper()
	root := filepath.Join(t.TempDir(), "assets")
	png, wav := testkit.PNG(t, 4, 4), testkit.WAV(8000, 1, 16, 400)
	var tiles, sides []testkit.File
	for i := range 40 {
		tiles = append(tiles, testkit.File{Path: fmt.Sprintf("Cells/cell_%02d.png", i), Data: png})
	}
	for i := range 15 {
		tiles = append(tiles, testkit.File{Path: fmt.Sprintf("Deep/Under/Here/cell_%02d.wav", i), Data: wav})
	}
	for i := range 20 {
		sides = append(sides, testkit.File{Path: fmt.Sprintf("Cells/cell_%02d.png", i), Data: png})
	}
	testkit.WriteZip(t, filepath.Join(root, "tiles.zip"), tiles...)
	testkit.WriteZip(t, filepath.Join(root, "sides.zip"), sides...)
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatalf("open the index: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	x := service.NewIndex(packfs.Opener{}, st).WithProber(probe.Prober{}).WithCache(packfs.NewLRU(1 << 20))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatalf("index the fixture: %v", err)
	}
	static := fstest.MapFS{"index.html": {Data: []byte(indexMarker)}, "app.js": {Data: []byte(appMarker)}, "style.css": {Data: []byte(styleMarker)}}
	return httpview.NewHandler(x, roots, static)
}

// walkSearch asks /api/search?<query>, then each next page with after=, until
// an answer has no next. it returns every hit's id in order and the answers.
func walkSearch(t *testing.T, h http.Handler, query url.Values) ([]string, []httpview.SearchResult) {
	t.Helper()
	var ids []string
	var pages []httpview.SearchResult
	for {
		page := searchOf(t, get(t, h, "/api/search?"+query.Encode()))
		pages = append(pages, page)
		for _, a := range page.Hits {
			ids = append(ids, a.ID)
		}
		if page.Next == "" {
			return ids, pages
		}
		if len(pages) > 200 {
			t.Fatalf("still a next after %d pages: the pages never end", len(pages))
		}
		query.Set("after", page.Next)
	}
}

// TestSearchPagesRoute: /api/search takes after=, the next of the page
// before, and answers next until the last page.
func TestSearchPagesRoute(t *testing.T) {
	h := newPagedServed(t)
	cases := []struct {
		name, kind, pack string
		limit, want      int
	}{
		{"pages_of_one_join_into_the_one_page_answer", "", "", 1, 75},
		{"pages_of_seven_join_into_the_one_page_answer", "", "", 7, 75},
		{"pages_that_end_exactly_full_join_into_the_one_page_answer", "", "", 25, 75},
		{"pages_through_ties_on_rank_have_no_duplicates_or_gaps", "image", "", 3, 60},
		{"kind_holds_across_pages", "audio", "", 4, 15},
		{"pack_holds_across_pages", "", "assets/tiles.zip", 6, 55},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			query := url.Values{"q": {"cell"}}
			if c.kind != "" {
				query.Set("kind", c.kind)
			}
			if c.pack != "" {
				query.Set("pack", c.pack)
			}
			all := url.Values{}
			for k, v := range query {
				all[k] = v
			}
			all.Set("limit", "10000")
			one := searchOf(t, get(t, h, "/api/search?"+all.Encode()))
			var want []string
			for _, a := range one.Hits {
				want = append(want, a.ID)
			}
			if len(want) != c.want || one.Next != "" {
				t.Fatalf("the one page answer: %d hits, next %q, want %d and no next", len(want), one.Next, c.want)
			}
			query.Set("limit", fmt.Sprint(c.limit))
			got, pages := walkSearch(t, h, query)
			if !slices.Equal(got, want) {
				t.Errorf("pages of %d joined:\n%q\nwant the one page answer:\n%q", c.limit, got, want)
			}
			seen := map[string]bool{}
			for _, id := range got {
				if seen[id] {
					t.Errorf("%s is on two pages", id)
				}
				seen[id] = true
			}
			if n := (c.want + c.limit - 1) / c.limit; len(pages) != n {
				t.Errorf("%d pages of %d for %d hits, want %d", len(pages), c.limit, c.want, n)
			}
			for i, p := range pages {
				if p.Total != c.want {
					t.Errorf("page %d says total %d, want %d on every page", i, p.Total, c.want)
				}
			}
		})
	}

	t.Run("the_last_page_leaves_next_out", func(t *testing.T) {
		w := get(t, h, "/api/search?q=cell&kind=audio&limit=100")
		var body map[string]json.RawMessage
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatalf("not json: %v: %s", err, w.Body)
		}
		if _, ok := body["next"]; ok {
			t.Errorf("the only page carries next: %s", w.Body)
		}
	})

	t.Run("a_page_short_of_the_end_carries_next", func(t *testing.T) {
		if page := searchOf(t, get(t, h, "/api/search?q=cell&limit=10")); page.Next == "" || len(page.Hits) != 10 {
			t.Errorf("q=cell&limit=10: %d hits, next %q, want 10 and a next", len(page.Hits), page.Next)
		}
	})

	t.Run("an_after_no_page_gave_is_a_400", func(t *testing.T) {
		wantJSONError(t, get(t, h, "/api/search?q=cell&after=garbage"), http.StatusBadRequest)
	})
}

// TestPacksRoute: GET /api/packs lists every pack, nested zips included,
// by key, for the pack filter, each with its own asset count: the bar.
func TestPacksRoute(t *testing.T) {
	s := newServed(t, nil)
	w := get(t, s.h, "/api/packs")
	if w.Code != http.StatusOK || mediaType(w) != "application/json" {
		t.Fatalf("GET /api/packs: status %d, %s, want 200 json: %s", w.Code, w.Header().Get("Content-Type"), w.Body)
	}
	var packs []httpview.Pack
	if err := json.Unmarshal(w.Body.Bytes(), &packs); err != nil {
		t.Fatalf("not a list of Pack: %v: %s", err, w.Body)
	}
	want := []httpview.Pack{{Key: kenneyKey, Name: "kenney", Assets: 7}, {Key: extraKey, Name: "extra", Assets: 1}, {Key: soundsKey, Name: "sounds", Assets: 1}}
	if !slices.Equal(packs, want) {
		t.Errorf("GET /api/packs: %+v, want %+v, sorted by key", packs, want)
	}
}
