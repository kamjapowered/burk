package cmd

import (
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/testkit"
)

// pagedJSON is burk search --json with the cursor of the page after it.
type pagedJSON struct {
	Total int `json:"total"`
	Hits  []struct {
		ID string `json:"id"`
	} `json:"hits"`
	Next *string `json:"next"`
}

// searchPage runs burk search door* --json with args on root and reads it.
func searchPage(t *testing.T, root string, args ...string) pagedJSON {
	t.Helper()
	args = append([]string{"search", "door*", "--json", "--root", root}, args...)
	out, err := run(t, args...)
	if err != nil {
		t.Fatalf("burk %s: %v", strings.Join(args, " "), err)
	}
	var doc pagedJSON
	if err := json.Unmarshal([]byte(out), &doc); err != nil {
		t.Fatalf("burk %s printed %q, not json: %v", strings.Join(args, " "), out, err)
	}
	return doc
}

// TestSearchAfter: burk search pages as /api/search does: --json says next,
// --after takes it.
func TestSearchAfter(t *testing.T) {
	t.Run("pages_of_one_through_after_join_into_the_one_page_search", func(t *testing.T) {
		root := writeSearchRoot(t, isolate(t))
		var want []string
		for _, h := range searchPage(t, root).Hits {
			want = append(want, h.ID)
		}
		var got []string
		args := []string{"--limit", "1"}
		for pages := 0; ; pages++ {
			if pages > len(want) {
				t.Fatalf("still a next after %d pages of 1 for %d hits", pages, len(want))
			}
			doc := searchPage(t, root, args...)
			if doc.Total != len(want) {
				t.Errorf("a page says total %d, want %d", doc.Total, len(want))
			}
			for _, h := range doc.Hits {
				got = append(got, h.ID)
			}
			if doc.Next == nil {
				break
			}
			args = []string{"--limit", "1", "--after", *doc.Next}
		}
		if len(want) != 3 || !slices.Equal(got, want) {
			t.Errorf("pages of 1 joined %q, want the one page search %q (3 hits)", got, want)
		}
	})

	t.Run("the_last_page_leaves_next_out", func(t *testing.T) {
		root := writeSearchRoot(t, isolate(t))
		if doc := searchPage(t, root); doc.Next != nil {
			t.Errorf("burk search door* --json, every hit on one page, says next %q", *doc.Next)
		}
	})

	t.Run("plain_text_takes_after_too", func(t *testing.T) {
		root := writeSearchRoot(t, isolate(t))
		first := searchPage(t, root, "--limit", "1")
		if first.Next == nil {
			t.Fatal("burk search door* --json --limit 1 says no next, want one")
		}
		second := searchPage(t, root, "--limit", "1", "--after", *first.Next)
		out, err := run(t, "search", "door*", "--limit", "1", "--after", *first.Next, "--root", root)
		if err != nil {
			t.Fatalf("burk search door* --after: %v", err)
		}
		if got := lines(out); len(got) == 0 || !strings.HasPrefix(got[0], second.Hits[0].ID+"  ") {
			t.Errorf("burk search door* --limit 1 --after printed\n%s\nwant first the hit %s", out, second.Hits[0].ID)
		}
	})

	t.Run("an_after_no_page_gave_is_an_error", func(t *testing.T) {
		root := writeSearchRoot(t, isolate(t))
		out, err := run(t, "search", "door*", "--after", "garbage", "--root", root)
		if err == nil || !strings.Contains(err.Error(), "bad cursor") || out != "" {
			t.Errorf("burk search door* --after garbage: %q, error %v, want nothing printed and a bad cursor error", out, err)
		}
	})

	t.Run("an_after_from_before_the_packs_changed_says_to_search_again", func(t *testing.T) {
		root := writeSearchRoot(t, isolate(t))
		first := searchPage(t, root, "--limit", "1")
		if first.Next == nil {
			t.Fatal("burk search door* --json --limit 1 says no next, want one")
		}
		testkit.WriteZip(t, filepath.Join(root, "more.zip"), testkit.File{Path: "door_new.png", Data: testkit.PNG(t, 2, 2)})
		out, err := run(t, "search", "door*", "--limit", "1", "--after", *first.Next, "--root", root)
		if err == nil || !strings.Contains(err.Error(), "stale cursor") || !strings.Contains(err.Error(), "search again") || out != "" {
			t.Errorf("burk search door* --after, the packs changed since: %q, error %v, want nothing printed and a stale cursor error saying to search again", out, err)
		}
	})
}
