package http_test

import (
	"encoding/json"
	"maps"
	"net/url"
	"testing"

	httpview "burk/view/http"
)

// TestPackCountsRoute: the bar's coins are the sum of /api/packs' asset
// counts, its jars the packs: every asset counted once, nested zips
// counting their own.
func TestPackCountsRoute(t *testing.T) {
	s := newServed(t, nil)
	var packs []httpview.Pack
	if err := json.Unmarshal(get(t, s.h, "/api/packs").Body.Bytes(), &packs); err != nil {
		t.Fatalf("GET /api/packs: %v", err)
	}
	sum := 0
	for _, p := range packs {
		sum += p.Assets
	}
	if len(packs) != 3 || sum != len(s.files) {
		t.Errorf("/api/packs gave %d packs of %d assets in all, want 3 of the fixture's %d", len(packs), sum, len(s.files))
	}
}

// TestSearchCountsRoute: /api/search counts the query's matches by kind,
// kind= ignored, every kind present, so every tab shows its number.
func TestSearchCountsRoute(t *testing.T) {
	s := newServed(t, nil)
	cases := []struct {
		name  string
		query string
		want  map[string]int
	}{
		{"counts_hold_every_kind_zeros_included", "q=door",
			map[string]int{"image": 2, "audio": 1, "font": 0, "model": 0, "video": 0, "animation": 0, "other": 0}},
		{"counts_ignore_kind", "q=door&kind=audio",
			map[string]int{"image": 2, "audio": 1, "font": 0, "model": 0, "video": 0, "animation": 0, "other": 0}},
		{"counts_with_a_kind_none_matched_still_count_the_others", "q=door&kind=font",
			map[string]int{"image": 2, "audio": 1, "font": 0, "model": 0, "video": 0, "animation": 0, "other": 0}},
		{"counts_hold_past_the_limit", "q=door&limit=1",
			map[string]int{"image": 2, "audio": 1, "font": 0, "model": 0, "video": 0, "animation": 0, "other": 0}},
		{"counts_keep_the_pack", "pack=" + url.QueryEscape(kenneyKey) + "&kind=image",
			map[string]int{"image": 3, "audio": 3, "font": 1, "model": 0, "video": 0, "animation": 0, "other": 1}}, // extra.zip nested in it
		{"no_match_counts_every_kind_0", "q=dragon",
			map[string]int{"image": 0, "audio": 0, "font": 0, "model": 0, "video": 0, "animation": 0, "other": 0}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			page := searchOf(t, get(t, s.h, "/api/search?"+c.query))
			if !maps.Equal(page.Counts, c.want) {
				t.Errorf("/api/search?%s counted %v, want %v", c.query, page.Counts, c.want)
			}
			if len(c.want) != 7 {
				t.Fatalf("the case wants %d tab tags, want 7", len(c.want))
			}
		})
	}
	t.Run("the_next_page_counts_the_same", func(t *testing.T) {
		first := searchOf(t, get(t, s.h, "/api/search?q=door&limit=1"))
		if first.Next == "" {
			t.Fatalf("/api/search?q=door&limit=1 has no next page")
		}
		next := searchOf(t, get(t, s.h, "/api/search?q=door&limit=1&after="+url.QueryEscape(first.Next)))
		if !maps.Equal(next.Counts, first.Counts) || len(next.Counts) != 7 {
			t.Errorf("the next page counted %v, want the first's %v", next.Counts, first.Counts)
		}
	})
}
