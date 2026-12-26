package store_test

import (
	"maps"
	"path/filepath"
	"testing"

	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/port"
)

// TestPackAssets: Packs gives each pack's own asset count, which the bar's
// coins add up and the jars count.
func TestPackAssets(t *testing.T) {
	t.Run("packs_give_each_packs_asset_count_nested_zips_counting_their_own", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		nested := model.Pack{Key: "assets/kenney.zip!/2D assets/Foo Bar.zip", Name: "Foo Bar", Kind: model.PackZip, Path: "kenney.zip!/2D assets/Foo Bar.zip", Size: 512}
		empty := model.Pack{Key: "assets/empty.zip", Name: "empty", Kind: model.PackZip, Path: "empty.zip", Size: 22}
		writes := []struct {
			p model.Pack
			a []model.Asset
		}{
			{kenney, []model.Asset{
				asset(kenney, "a.png", model.KindImage, 1, 1),
				asset(kenney, "b.ogg", model.KindAudio, 1, 2),
				asset(kenney, "c.glb", model.KindModel, 1, 3),
			}},
			{nested, []model.Asset{asset(nested, "d.png", model.KindImage, 1, 4)}},
			{empty, nil},
		}
		for _, w := range writes {
			if err := s.ReplacePack(w.p, w.a); err != nil {
				t.Fatalf("ReplacePack(%s): %v", w.p.Key, err)
			}
		}
		got := packAssets(t, s)
		want := map[string]int{kenney.Key: 3, nested.Key: 1, empty.Key: 0}
		if !maps.Equal(got, want) {
			t.Errorf("Packs gave the asset counts %v, want %v", got, want)
		}
		_, assets, err := s.Counts()
		if err != nil {
			t.Fatalf("Counts: %v", err)
		}
		sum := 0
		for _, n := range got {
			sum += n
		}
		if sum != assets {
			t.Errorf("the packs' asset counts add up to %d, want the index's %d assets", sum, assets)
		}
	})
	t.Run("a_replaced_pack_gives_its_new_count", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		a := asset(kenney, "a.png", model.KindImage, 1, 1)
		b := asset(kenney, "b.png", model.KindImage, 2, 2)
		if err := s.ReplacePack(kenney, []model.Asset{a, b}); err != nil {
			t.Fatalf("first ReplacePack: %v", err)
		}
		if err := s.ReplacePack(kenney, []model.Asset{a}); err != nil {
			t.Fatalf("second ReplacePack: %v", err)
		}
		if got := packAssets(t, s)[kenney.Key]; got != 1 {
			t.Errorf("Packs gave %s %d assets after it was replaced with 1, want 1", kenney.Key, got)
		}
	})
	t.Run("the_count_comes_from_the_assets_written_not_the_packs_field", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		p := kenney
		p.Assets = 99
		if err := s.ReplacePack(p, []model.Asset{asset(kenney, "a.png", model.KindImage, 1, 1)}); err != nil {
			t.Fatalf("ReplacePack: %v", err)
		}
		if got := packAssets(t, s)[kenney.Key]; got != 1 {
			t.Errorf("Packs gave %s %d assets, want the 1 written", kenney.Key, got)
		}
	})
}

// packAssets is each pack's asset count, as Packs gives it, by key.
func packAssets(t *testing.T, s *store.Store) map[string]int {
	t.Helper()
	packs, err := s.Packs()
	if err != nil {
		t.Fatalf("Packs: %v", err)
	}
	out := map[string]int{}
	for _, p := range packs {
		out[p.Key] = p.Assets
	}
	return out
}

// TestSearchCounts: a search's page counts its matches by kind with the
// query's kind ignored, so every kind tab shows its number.
func TestSearchCounts(t *testing.T) {
	s := pagedStore(t)
	cases := []struct {
		name string
		q    model.Query
		want map[model.Kind]int
	}{
		{"counts_are_by_kind_and_add_up_to_the_total",
			cellQuery("", "", 10), map[model.Kind]int{model.KindImage: 60, model.KindAudio: 15}},
		{"a_kind_filter_is_ignored_by_the_counts",
			cellQuery(model.KindAudio, "", 10), map[model.Kind]int{model.KindImage: 60, model.KindAudio: 15}},
		{"a_kind_none_matched_still_counts_the_others",
			cellQuery(model.KindFont, "", 10), map[model.Kind]int{model.KindImage: 60, model.KindAudio: 15}},
		{"a_pack_filter_holds_in_the_counts",
			cellQuery(model.KindImage, tilesPack.Key, 10), map[model.Kind]int{model.KindImage: 40, model.KindAudio: 15}},
		{"a_pack_alone_counts_every_asset_of_it",
			model.Query{Pack: sidesPack.Key, Kind: model.KindAudio, Limit: 10}, map[model.Kind]int{model.KindImage: 20}},
		{"the_terms_hold_in_the_counts",
			model.Query{Terms: []model.Term{{Word: "deep"}}, Limit: 10}, map[model.Kind]int{model.KindAudio: 15}},
		{"no_match_counts_nothing",
			model.Query{Terms: []model.Term{{Word: "dragon"}}, Limit: 10}, map[model.Kind]int{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			page, err := s.Search(c.q)
			if err != nil {
				t.Fatalf("Search: %v", err)
			}
			if !sameCounts(page.Counts, c.want) {
				t.Errorf("Search(%+v) counted %v, want %v", c.q, page.Counts, c.want)
			}
			if c.q.Kind == "" {
				sum := 0
				for _, n := range page.Counts {
					sum += n
				}
				if sum != page.Total {
					t.Errorf("the counts add up to %d, want the total %d", sum, page.Total)
				}
			} else if page.Total != page.Counts[c.q.Kind] {
				t.Errorf("the total is %d, want the count of %s, %d", page.Total, c.q.Kind, page.Counts[c.q.Kind])
			}
		})
	}
	t.Run("every_page_counts_the_whole_search", func(t *testing.T) {
		q := cellQuery(model.KindAudio, "", 4)
		_, pages := walkPages(t, s, q)
		want := map[model.Kind]int{model.KindImage: 60, model.KindAudio: 15}
		for i, p := range pages {
			if !sameCounts(p.Counts, want) {
				t.Errorf("page %d counted %v, want %v", i+1, p.Counts, want)
			}
		}
	})
	t.Run("a_tag_holds_in_the_counts", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		roof := asset(kenney, "roof.png", model.KindImage, 1, 1)
		rain := asset(kenney, "roof_rain.ogg", model.KindAudio, 1, 2)
		tile := asset(kenney, "roof_tile.png", model.KindImage, 1, 3)
		err := s.ReplaceStamped(port.Stamped{Pack: kenney, Assets: []model.Asset{roof, rain, tile},
			Tags: port.PackTags{Key: kenney.Key, Fingerprint: "f", Assets: map[string][]string{
				roof.Locator: {"medieval"}, rain.Locator: {"medieval"},
			}}})
		if err != nil {
			t.Fatalf("ReplaceStamped: %v", err)
		}
		page, err := s.Search(model.Query{Terms: []model.Term{{Word: "roof"}}, Tags: []string{"medieval"}, Kind: model.KindImage, Limit: 10})
		if err != nil {
			t.Fatalf("Search: %v", err)
		}
		if want := map[model.Kind]int{model.KindImage: 1, model.KindAudio: 1}; !sameCounts(page.Counts, want) {
			t.Errorf("roof tagged medieval counted %v, want %v", page.Counts, want)
		}
	})
}

// sameCounts is whether got and want hold the same counts, a kind absent
// from one being 0 in it.
func sameCounts(got, want map[model.Kind]int) bool {
	for _, k := range []model.Kind{"image", "audio", "video", "model", "animation", "font", "other"} {
		if got[k] != want[k] {
			return false
		}
	}
	return len(got) <= 7
}
