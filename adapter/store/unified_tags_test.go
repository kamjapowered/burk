package store_test

import (
	"path/filepath"
	"slices"
	"testing"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

func TestUnifiedTags(t *testing.T) {
	t.Run("unified_tags_are_stored_in_asset_tags_pack_tags_and_assets_fts", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s := open(t, path)
		btn := asset(kenney, "UI/button.png", model.KindImage, 100, 1)
		step := asset(kenney, "Audio/footstep.ogg", model.KindAudio, 200, 2)
		step.Duration = 500 * time.Millisecond
		err := s.ReplaceStamped(port.Stamped{
			Pack:   kenney,
			Assets: []model.Asset{btn, step},
			Tags: port.PackTags{
				Key:         kenney.Key,
				Fingerprint: "fp1",
				Assets:      map[string][]string{btn.Locator: {"cozy"}},
			},
		})
		if err != nil {
			t.Fatalf("ReplaceStamped: %v", err)
		}

		db := raw(t, path)
		for _, want := range []struct {
			tag   string
			count int
		}{
			{"image", 1},
			{"ui", 1},
			{"cozy", 1},
			{"audio", 1},
			{"sfx", 1},
		} {
			var n int
			if err := db.QueryRow(`SELECT count(*) FROM asset_tags WHERE tag = ?`, want.tag).Scan(&n); err != nil {
				t.Fatalf("query asset_tags for %q: %v", want.tag, err)
			}
			if n != want.count {
				t.Errorf("asset_tags count for %q = %d, want %d", want.tag, n, want.count)
			}
			var pn int
			if err := db.QueryRow(`SELECT assets FROM pack_tags WHERE pack = ? AND tag = ?`, kenney.Key, want.tag).Scan(&pn); err != nil {
				t.Fatalf("query pack_tags for %q: %v", want.tag, err)
			}
			if pn != want.count {
				t.Errorf("pack_tags count for %q = %d, want %d", want.tag, pn, want.count)
			}
			var fn int
			if err := db.QueryRow(`SELECT count(*) FROM assets_fts WHERE assets_fts MATCH ?`, "tags : "+want.tag).Scan(&fn); err != nil {
				t.Fatalf("query assets_fts for %q: %v", want.tag, err)
			}
			if fn != want.count {
				t.Errorf("assets_fts tags match for %q = %d, want %d", want.tag, fn, want.count)
			}
		}
	})

	t.Run("retag_updates_owner_tags_while_preserving_derived_tags", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s := open(t, path)
		btn := asset(kenney, "UI/button.png", model.KindImage, 100, 1)
		err := s.ReplaceStamped(port.Stamped{
			Pack:   kenney,
			Assets: []model.Asset{btn},
			Tags: port.PackTags{
				Key:         kenney.Key,
				Fingerprint: "fp1",
				Assets:      map[string][]string{btn.Locator: {"cozy"}},
			},
		})
		if err != nil {
			t.Fatalf("ReplaceStamped: %v", err)
		}
		err = s.Retag(port.PackTags{
			Key:         kenney.Key,
			Fingerprint: "fp2",
			Assets:      map[string][]string{btn.Locator: {"medieval"}},
		})
		if err != nil {
			t.Fatalf("Retag: %v", err)
		}

		for _, tag := range []string{"medieval", "ui", "image"} {
			page, err := s.Search(model.Query{Tags: []string{tag}, Limit: 10})
			if err != nil {
				t.Fatalf("Search tag %q: %v", tag, err)
			}
			if page.Total != 1 || len(page.Hits) != 1 || page.Hits[0].ID != btn.ID {
				t.Errorf("Search tag %q after Retag = %d hits, want btn", tag, page.Total)
			}
		}
		page, err := s.Search(model.Query{Tags: []string{"cozy"}, Limit: 10})
		if err != nil {
			t.Fatalf("Search removed tag cozy: %v", err)
		}
		if page.Total != 0 {
			t.Errorf("Search removed tag cozy = %d hits, want 0", page.Total)
		}
	})

	t.Run("search_with_multiple_tags_uses_and_semantics_across_derived_and_owner_tags", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		btn := asset(kenney, "UI/button.png", model.KindImage, 100, 1)
		panel := asset(kenney, "UI/panel.png", model.KindImage, 100, 2)
		hero := asset(kenney, "Sprites/hero.png", model.KindImage, 100, 3)
		err := s.ReplaceStamped(port.Stamped{
			Pack:   kenney,
			Assets: []model.Asset{btn, panel, hero},
			Tags: port.PackTags{
				Key:         kenney.Key,
				Fingerprint: "fp1",
				Assets: map[string][]string{
					btn.Locator:  {"medieval"},
					hero.Locator: {"medieval"},
				},
			},
		})
		if err != nil {
			t.Fatalf("ReplaceStamped: %v", err)
		}

		page, err := s.Search(model.Query{Tags: []string{"ui", "medieval"}, Limit: 10})
		if err != nil {
			t.Fatalf("Search [ui medieval]: %v", err)
		}
		if page.Total != 1 || len(page.Hits) != 1 || page.Hits[0].ID != btn.ID {
			t.Errorf("Search [ui medieval] = %+v, want only %s", page.Hits, btn.Path)
		}
	})

	t.Run("kind_filter_acts_as_sugar_for_tag_and_counts_unified_kind_tags", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		img := asset(kenney, "Sprites/fake_sound.png", model.KindImage, 100, 1)
		snd := asset(kenney, "Audio/real.ogg", model.KindAudio, 200, 2)
		snd.Duration = 500 * time.Millisecond
		err := s.ReplaceStamped(port.Stamped{
			Pack:   kenney,
			Assets: []model.Asset{img, snd},
			Tags: port.PackTags{
				Key:         kenney.Key,
				Fingerprint: "fp1",
				Assets:      map[string][]string{img.Locator: {"audio"}},
			},
		})
		if err != nil {
			t.Fatalf("ReplaceStamped: %v", err)
		}

		page, err := s.Search(model.Query{Kind: model.KindAudio, Limit: 10})
		if err != nil {
			t.Fatalf("Search KindAudio: %v", err)
		}
		var got []string
		for _, h := range page.Hits {
			got = append(got, h.ID)
		}
		slices.Sort(got)
		want := []string{img.ID, snd.ID}
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Errorf("Search(Kind: audio) hits = %q, want %q", got, want)
		}
		if page.Total != 2 {
			t.Errorf("Search(Kind: audio) total = %d, want 2", page.Total)
		}
		if page.Counts[model.KindAudio] != 2 {
			t.Errorf("Search(Kind: audio) Counts[audio] = %d, want 2", page.Counts[model.KindAudio])
		}
		if page.Counts[model.KindImage] != 1 {
			t.Errorf("Search(Kind: audio) Counts[image] = %d, want 1", page.Counts[model.KindImage])
		}
	})

	t.Run("page_tag_counts_reports_non_kind_tags_matching_the_query", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		btn := asset(kenney, "UI/button.png", model.KindImage, 100, 1)
		icon := asset(kenney, "UI/Icons/sword.png", model.KindImage, 100, 2)
		hit := asset(kenney, "Audio/hit.ogg", model.KindAudio, 200, 3)
		hit.Duration = 500 * time.Millisecond
		err := s.ReplaceStamped(port.Stamped{
			Pack:   kenney,
			Assets: []model.Asset{btn, icon, hit},
			Tags: port.PackTags{
				Key:         kenney.Key,
				Fingerprint: "fp1",
				Assets:      map[string][]string{btn.Locator: {"medieval"}},
			},
		})
		if err != nil {
			t.Fatalf("ReplaceStamped: %v", err)
		}

		all, err := s.Search(model.Query{Limit: 10})
		if err != nil {
			t.Fatalf("Search all: %v", err)
		}
		for _, k := range []string{"image", "audio", "video", "model", "animation", "font", "other"} {
			if n, ok := all.TagCounts[k]; ok {
				t.Errorf("TagCounts included kind tag %q = %d, want only non-kind tags", k, n)
			}
		}
		wantAll := map[string]int{"ui": 2, "icons": 1, "medieval": 1, "sfx": 1}
		for tag, want := range wantAll {
			if got := all.TagCounts[tag]; got != want {
				t.Errorf("all TagCounts[%q] = %d, want %d (full: %v)", tag, got, want, all.TagCounts)
			}
		}

		imgs, err := s.Search(model.Query{Kind: model.KindImage, Limit: 10})
		if err != nil {
			t.Fatalf("Search KindImage: %v", err)
		}
		if got := imgs.TagCounts["ui"]; got != 2 {
			t.Errorf("image TagCounts[ui] = %d, want 2 (full: %v)", got, imgs.TagCounts)
		}
		if got := imgs.TagCounts["sfx"]; got != 0 {
			t.Errorf("image TagCounts[sfx] = %d, want 0 (scoped to active query)", got)
		}
	})
}
