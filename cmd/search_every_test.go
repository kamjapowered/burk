package cmd

import (
	"encoding/json"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// everyJSON is burk search --json's and /api/search's document, as far as
// listing every asset reads it.
type everyJSON struct {
	Total  int            `json:"total"`
	Counts map[string]int `json:"counts"`
	Hits   []struct {
		ID string `json:"id"`
	} `json:"hits"`
	Next string `json:"next"`
}

func (d everyJSON) ids() []string {
	var ids []string
	for _, h := range d.Hits {
		ids = append(ids, h.ID)
	}
	return ids
}

// everyCounts is writeSearchRoot's assets by kind, every kind present.
var everyCounts = map[string]int{"image": 5, "audio": 7, "font": 1, "model": 1, "animation": 0, "video": 0, "other": 0}

// TestSearchEvery: burk search with no terms and no filter lists every
// asset, by pack key, then path, paged like any search.
func TestSearchEvery(t *testing.T) {
	home := isolate(t)
	root := writeSearchRoot(t, home)
	every := hitOrder(golden(t, "search_every.txt"))

	t.Run("no_terms_lists_every_asset_by_pack_then_path", func(t *testing.T) {
		cmdGolden(t, "search_every.txt", burkOK(t, "search", "--root", root))
	})

	// what holds no word is no term: the same listing, not an error.
	for _, c := range []struct {
		name string
		args []string
	}{
		{"an_empty_term_is_no_terms", []string{""}},
		{"a_star_alone_is_no_terms", []string{"*"}},
		{"a_hyphen_alone_is_no_terms", []string{"-"}},
		{"an_empty_tag_is_no_filter", []string{"--tag", ""}},
	} {
		t.Run(c.name, func(t *testing.T) {
			cmdGolden(t, "search_every.txt", burkOK(t, append([]string{"search", "--root", root}, c.args...)...))
		})
	}

	t.Run("the_plain_text_says_how_many_more_past_the_limit", func(t *testing.T) {
		out := burkOK(t, "search", "--limit", "3", "--root", root)
		want := strings.Join(lines(golden(t, "search_every.txt"))[:3], "\n") + "\n11 more: --limit 14 lists all\n"
		if out != want {
			t.Errorf("burk search --limit 3 printed\n%s\nwant\n%s", out, want)
		}
	})

	t.Run("json_holds_every_asset_with_counts_total_and_next", func(t *testing.T) {
		d := searchEveryJSON(t, "search", "--json", "--limit", "5", "--root", root)
		if d.Total != 14 || !maps.Equal(d.Counts, everyCounts) || !slices.Equal(d.ids(), every[:5]) || d.Next == "" {
			t.Errorf("burk search --json --limit 5: total %d, counts %v, ids %q, next %q; want 14, %v, %q and a next",
				d.Total, d.Counts, d.ids(), d.Next, everyCounts, every[:5])
		}
	})

	t.Run("pages_by_after_join_into_the_one_listing", func(t *testing.T) {
		var got []string
		after := ""
		for range len(every) + 1 {
			args := []string{"search", "--json", "--limit", "3", "--root", root}
			if after != "" {
				args = append(args, "--after", after)
			}
			d := searchEveryJSON(t, args...)
			if d.Total != 14 {
				t.Fatalf("a page says total %d, want 14 on every page", d.Total)
			}
			got = append(got, d.ids()...)
			if after = d.Next; after == "" {
				break
			}
		}
		if !slices.Equal(got, every) {
			t.Errorf("pages of 3 joined:\n%q\nwant the one listing:\n%q", got, every)
		}
	})

	t.Run("a_kind_alone_lists_every_asset_of_it", func(t *testing.T) {
		var want []string
		for _, l := range lines(golden(t, "search_every.txt")) {
			if strings.Split(l, "  ")[1] == "audio" {
				want = append(want, strings.Split(l, "  ")[0])
			}
		}
		d := searchEveryJSON(t, "search", "--type", "audio", "--json", "--root", root)
		if d.Total != 7 || !maps.Equal(d.Counts, everyCounts) || !slices.Equal(d.ids(), want) {
			t.Errorf("burk search --type audio: total %d, counts %v, ids %q; want 7, %v, %q", d.Total, d.Counts, d.ids(), everyCounts, want)
		}
	})
}

// TestServeEvery: /api/search with an empty query answers what burk search
// with no terms prints: testdata/search_every.txt, counted by kind.
func TestServeEvery(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := writeSearchRoot(t, home)
	base := startServe(t, bin, root)
	every := hitOrder(golden(t, "search_every.txt"))
	for _, target := range []string{"/api/search?limit=100", "/api/search?q=&limit=100", "/api/search?q=&kind=&pack=&tag=&limit=100"} {
		t.Run(target, func(t *testing.T) {
			status, body := apiDo(t, base, http.MethodGet, target, "")
			var d everyJSON
			if status != http.StatusOK || json.Unmarshal(body, &d) != nil {
				t.Fatalf("GET %s: status %d: %s, want 200 json", target, status, body)
			}
			if d.Total != len(every) || !maps.Equal(d.Counts, everyCounts) || !slices.Equal(d.ids(), every) {
				t.Errorf("GET %s: total %d, counts %v, ids %q; want burk search's %d, %v, %q", target, d.Total, d.Counts, d.ids(), len(every), everyCounts, every)
			}
		})
	}
	t.Run("the_api_pages_every_asset_with_next", func(t *testing.T) {
		status, body := apiDo(t, base, http.MethodGet, "/api/search?q=&limit=5", "")
		var d everyJSON
		if status != http.StatusOK || json.Unmarshal(body, &d) != nil {
			t.Fatalf("status %d: %s, want 200 json", status, body)
		}
		if d.Total != 14 || len(d.Hits) != 5 || d.Next == "" || !maps.Equal(d.Counts, everyCounts) {
			t.Errorf("q=&limit=5: total %d, %d hits, next %q, counts %v; want 14, 5, a next and %v", d.Total, len(d.Hits), d.Next, d.Counts, everyCounts)
		}
	})
}

// searchEveryJSON runs burk with args and reads its json document.
func searchEveryJSON(t *testing.T, args ...string) everyJSON {
	t.Helper()
	var d everyJSON
	if err := json.Unmarshal([]byte(burkOK(t, args...)), &d); err != nil {
		t.Fatalf("burk %s: not json: %v", strings.Join(args, " "), err)
	}
	return d
}

// golden is testdata/name's text.
func golden(t *testing.T, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
