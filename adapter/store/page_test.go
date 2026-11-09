package store_test

import (
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"testing"

	"burk/adapter/store"
	"burk/domain/model"
)

// the packs of pagedStore. tiles and sides hold the same paths, so their
// hits tie on rank and on path, and only the id orders them.
var (
	tilesPack = model.Pack{Key: "assets/tiles.zip", Name: "tiles", Kind: model.PackZip, Path: "tiles.zip", Size: 1}
	sidesPack = model.Pack{Key: "assets/sides.zip", Name: "sides", Kind: model.PackZip, Path: "sides.zip", Size: 1}
)

// pagedStore is a store holding 75 assets that all match "cell":
//
//	tiles.zip  Cells/cell_00.png … cell_39.png    40 images, alike: one rank
//	           Deep/Under/Here/cell_00.wav … 14   15 sounds, a rank of their own
//	sides.zip  Cells/cell_00.png … cell_19.png    20 images, tiles' paths again
func pagedStore(t *testing.T) *store.Store {
	t.Helper()
	s := open(t, filepath.Join(t.TempDir(), "index.db"))
	var tiles, sides []model.Asset
	for i := range 40 {
		tiles = append(tiles, asset(tilesPack, fmt.Sprintf("Cells/cell_%02d.png", i), model.KindImage, 1, 1))
	}
	for i := range 15 {
		tiles = append(tiles, asset(tilesPack, fmt.Sprintf("Deep/Under/Here/cell_%02d.wav", i), model.KindAudio, 1, 1))
	}
	for i := range 20 {
		sides = append(sides, asset(sidesPack, fmt.Sprintf("Cells/cell_%02d.png", i), model.KindImage, 1, 1))
	}
	for _, w := range []struct {
		p model.Pack
		a []model.Asset
	}{{tilesPack, tiles}, {sidesPack, sides}} {
		if err := s.ReplacePack(w.p, w.a); err != nil {
			t.Fatalf("ReplacePack(%s): %v", w.p.Key, err)
		}
	}
	return s
}

// cellQuery is "cell" with the filters given, limit hits a page.
func cellQuery(kind model.Kind, pack string, limit int) model.Query {
	return model.Query{Terms: []model.Term{{Word: "cell"}}, Kind: kind, Pack: pack, Limit: limit}
}

// walkPages asks q's first page, then each next one, until a page has no
// Next. it returns every hit's locator in order and the pages, failing
// after more pages than hits could fill.
func walkPages(t *testing.T, s *store.Store, q model.Query) ([]string, []model.Page) {
	t.Helper()
	var locs []string
	var pages []model.Page
	for {
		page, err := s.Search(q)
		if err != nil {
			t.Fatalf("Search(after %q): %v", q.After, err)
		}
		pages = append(pages, page)
		for _, h := range page.Hits {
			locs = append(locs, h.Locator)
		}
		if page.Next == "" {
			return locs, pages
		}
		if len(pages) > 200 {
			t.Fatalf("still a Next after %d pages of %d: the pages never end", len(pages), q.Limit)
		}
		q.After = page.Next
	}
}

// onePage is q's hits in one page, as burk search lists them.
func onePage(t *testing.T, s *store.Store, q model.Query) []string {
	t.Helper()
	q.Limit = 10_000
	page, err := s.Search(q)
	if err != nil {
		t.Fatalf("Search: %v", err)
	}
	var locs []string
	for _, h := range page.Hits {
		locs = append(locs, h.Locator)
	}
	return locs
}

// TestSearchPages: pages are keyset on the search's order (rank, then path,
// then id), so the grid asks for the next page without offsets.
func TestSearchPages(t *testing.T) {
	s := pagedStore(t)

	cases := []struct {
		name  string
		kind  model.Kind
		pack  string
		limit int
		want  int // hits in all
	}{
		{"pages_of_one_join_into_the_one_page_search", "", "", 1, 75},
		{"pages_of_seven_join_into_the_one_page_search", "", "", 7, 75},
		{"pages_that_end_exactly_full_join_into_the_one_page_search", "", "", 25, 75},
		{"pages_through_ties_on_rank_and_path_have_no_duplicates_or_gaps", model.KindImage, "", 3, 60},
		{"a_kind_filter_holds_across_pages", model.KindAudio, "", 4, 15},
		{"a_pack_filter_holds_across_pages", "", tilesPack.Key, 6, 55},
		{"one_page_holding_every_hit_has_no_next", "", "", 75, 75},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			q := cellQuery(c.kind, c.pack, c.limit)
			want := onePage(t, s, q)
			if len(want) != c.want {
				t.Fatalf("the one page search holds %d hits, want %d: the fixture is wrong", len(want), c.want)
			}
			got, pages := walkPages(t, s, q)
			if !slices.Equal(got, want) {
				t.Errorf("pages of %d joined:\n%q\nwant the one page search:\n%q", c.limit, got, want)
			}
			seen := map[string]bool{}
			for _, l := range got {
				if seen[l] {
					t.Errorf("%s is on two pages", l)
				}
				seen[l] = true
			}
			if wantPages := (c.want + c.limit - 1) / c.limit; len(pages) != wantPages {
				t.Errorf("%d pages of %d for %d hits, want %d", len(pages), c.limit, c.want, wantPages)
			}
			for i, p := range pages {
				if p.Total != c.want {
					t.Errorf("page %d says total %d, want %d on every page", i, p.Total, c.want)
				}
				if i < len(pages)-1 && len(p.Hits) != c.limit {
					t.Errorf("page %d holds %d hits, want %d: only the last page is short", i, len(p.Hits), c.limit)
				}
			}
		})
	}

	t.Run("no_hits_is_one_page_with_no_next", func(t *testing.T) {
		q := model.Query{Terms: []model.Term{{Word: "zzzz"}}, Limit: 5}
		page, err := s.Search(q)
		if err != nil {
			t.Fatal(err)
		}
		if page.Total != 0 || len(page.Hits) != 0 || page.Next != "" {
			t.Errorf("zzzz: total %d, %d hits, next %q, want none and no next", page.Total, len(page.Hits), page.Next)
		}
	})

	t.Run("a_cursor_no_page_gave_is_err_bad_cursor", func(t *testing.T) {
		for _, after := range []string{"garbage", "!!", "\x00"} {
			q := cellQuery("", "", 5)
			q.After = after
			_, err := s.Search(q)
			if !errors.Is(err, model.ErrBadCursor) {
				t.Errorf("after %q: error %v, want model.ErrBadCursor", after, err)
			}
		}
	})
}
