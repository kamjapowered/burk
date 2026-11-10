package store_test

import (
	"fmt"
	"path/filepath"
	"slices"
	"testing"

	"burk/domain/model"
)

// TestSearchEvery: a query with no word and no tag lists every asset,
// sorted by pack key, then path, paged and counted like any search.
func TestSearchEvery(t *testing.T) {
	s := pagedStore(t)
	// sides.zip's key comes before tiles.zip's: all of sides, then all of
	// tiles, each by path. by path alone, the two packs' cells would interleave.
	var every []string
	for i := range 20 {
		every = append(every, fmt.Sprintf("%s!/Cells/cell_%02d.png", sidesPack.Key, i))
	}
	for i := range 40 {
		every = append(every, fmt.Sprintf("%s!/Cells/cell_%02d.png", tilesPack.Key, i))
	}
	var sounds []string
	for i := range 15 {
		sounds = append(sounds, fmt.Sprintf("%s!/Deep/Under/Here/cell_%02d.wav", tilesPack.Key, i))
	}
	every = append(every, sounds...)

	t.Run("no_terms_lists_every_asset_by_pack_then_path", func(t *testing.T) {
		if got := onePage(t, s, model.Query{}); !slices.Equal(got, every) {
			t.Errorf("no terms listed\n%q\nwant every asset by pack, then path:\n%q", got, every)
		}
	})

	t.Run("no_terms_counts_every_asset_by_kind", func(t *testing.T) {
		page, err := s.Search(model.Query{Limit: 5})
		if err != nil {
			t.Fatal(err)
		}
		want := map[model.Kind]int{model.KindImage: 60, model.KindAudio: 15}
		if page.Total != 75 || !sameCounts(page.Counts, want) || len(page.Hits) != 5 || page.Next == "" {
			t.Errorf("no terms, limit 5: total %d, counts %v, %d hits, next %q; want 75, %v, 5 and a next", page.Total, page.Counts, len(page.Hits), page.Next, want)
		}
	})

	for _, limit := range []int{1, 7, 25, 75} {
		t.Run(fmt.Sprintf("pages_of_%d_join_into_the_one_listing", limit), func(t *testing.T) {
			got, pages := walkPages(t, s, model.Query{Limit: limit})
			if !slices.Equal(got, every) {
				t.Errorf("pages of %d joined:\n%q\nwant\n%q", limit, got, every)
			}
			if want := (75 + limit - 1) / limit; len(pages) != want {
				t.Errorf("%d pages of %d, want %d", len(pages), limit, want)
			}
		})
	}

	t.Run("a_kind_alone_lists_every_asset_of_it_by_pack_then_path", func(t *testing.T) {
		got, _ := walkPages(t, s, model.Query{Kind: model.KindAudio, Limit: 4})
		if !slices.Equal(got, sounds) {
			t.Errorf("audio alone listed\n%q\nwant\n%q", got, sounds)
		}
	})
}

// TestSearchEveryNested: a pack's nested zips follow it, as their keys do.
func TestSearchEveryNested(t *testing.T) {
	s := open(t, filepath.Join(t.TempDir(), "index.db"))
	a := model.Pack{Key: "assets/a.zip", Name: "a", Kind: model.PackZip, Path: "a.zip", Size: 1}
	inner := model.Pack{Key: "assets/a.zip!/n.zip", Name: "n", Kind: model.PackZip, Path: "a.zip!/n.zip", Size: 1}
	b := model.Pack{Key: "assets/b.zip", Name: "b", Kind: model.PackZip, Path: "b.zip", Size: 1}
	for _, w := range []struct {
		p    model.Pack
		path string
	}{{b, "a.png"}, {inner, "a.png"}, {a, "z.png"}} {
		if err := s.ReplacePack(w.p, []model.Asset{asset(w.p, w.path, model.KindImage, 1, 1)}); err != nil {
			t.Fatalf("ReplacePack(%s): %v", w.p.Key, err)
		}
	}
	cases := []struct {
		name string
		q    model.Query
		want []string
	}{
		{"every_asset_puts_a_nested_zip_after_its_pack", model.Query{},
			[]string{"assets/a.zip!/z.png", "assets/a.zip!/n.zip!/a.png", "assets/b.zip!/a.png"}},
		{"a_pack_alone_lists_its_own_then_its_nested_zips", model.Query{Pack: a.Key},
			[]string{"assets/a.zip!/z.png", "assets/a.zip!/n.zip!/a.png"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := onePage(t, s, c.q); !slices.Equal(got, c.want) {
				t.Errorf("listed %q, want %q", got, c.want)
			}
		})
	}
}
