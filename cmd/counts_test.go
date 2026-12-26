package cmd

import (
	"encoding/json"
	"fmt"
	"maps"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"burk/domain/model"
)

// the folder pack of writeSearchRoot.
const soundsKey = "assets/sounds"

// searchRootAssets is each pack of writeSearchRoot's own asset count.
var searchRootAssets = map[string]int{kenneyKey: 9, psxKey: 3, soundsKey: 1, oldKey: 1}

// TestPackCounts: burk packs gives each pack's asset count, the bar's coins
// (their sum) and jars (the packs).
func TestPackCounts(t *testing.T) {
	t.Run("packs_prints_each_packs_asset_count_last", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		out, err := run(t, "packs", "--root", root)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		got := map[string]int{}
		for _, l := range lines(out) {
			fields := strings.Split(l, "  ")
			var n int
			if err := json.Unmarshal([]byte(fields[len(fields)-1]), &n); err != nil {
				t.Fatalf("burk packs printed %q: its last field is no count: %v", l, err)
			}
			got[fields[0]] = n
		}
		if !maps.Equal(got, searchRootAssets) {
			t.Errorf("burk packs printed\n%s\nwant the asset counts %v", out, searchRootAssets)
		}
	})
	t.Run("packs_json_gives_each_packs_asset_count", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		got := map[string]int{}
		for _, l := range packsJSON(t, "--root", root) {
			fields := strings.Split(l, "  ")
			var n int
			if err := json.Unmarshal([]byte(fields[len(fields)-1]), &n); err != nil {
				t.Fatal(err)
			}
			got[fields[0]] = n
		}
		if !maps.Equal(got, searchRootAssets) {
			t.Errorf("burk packs --json gave the asset counts %v, want %v", got, searchRootAssets)
		}
	})
	t.Run("the_packs_asset_counts_add_up_to_what_index_counts", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		collection := writeCollection(t, root)
		out, err := run(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("burk index: %v", err)
		}
		m := regexp.MustCompile(`^indexed (\d+) packs, (\d+) assets in `).FindStringSubmatch(out)
		if m == nil {
			t.Fatalf("burk index printed %q, want indexed <n> packs, <n> assets in <time>", out)
		}
		packs, assets := 0, 0
		for _, l := range packsJSON(t, "--root", root) {
			fields := strings.Split(l, "  ")
			var n int
			if err := json.Unmarshal([]byte(fields[len(fields)-1]), &n); err != nil {
				t.Fatal(err)
			}
			packs++
			assets += n
		}
		want := 0
		for _, w := range collection {
			want += len(wantAssets(w))
		}
		if got := fmt.Sprintf("%d %d", packs, assets); got != m[1]+" "+m[2] || assets != want {
			t.Errorf("burk packs --json gave %d packs of %d assets in all, want burk index's %s of %s, and %d assets", packs, assets, m[1], m[2], want)
		}
	})
}

// countsJSON is burk search --json's document with its counts.
type countsJSON struct {
	Total  int             `json:"total"`
	Counts map[string]*int `json:"counts"`
	Hits   []struct {
		Kind string `json:"kind"`
	} `json:"hits"`
}

// TestSearchCounts: burk search --json counts the query's matches by kind,
// its --type ignored, every kind present, so every tab shows its number.
func TestSearchCounts(t *testing.T) {
	cases := []struct {
		name string
		args []string
		want map[model.Kind]int // a kind left out is 0
	}{
		{"json_counts_the_matches_of_every_kind", []string{"door*"},
			map[model.Kind]int{model.KindImage: 2, model.KindAudio: 1}},
		{"json_counts_ignore_the_type", []string{"door*", "--type", "audio"},
			map[model.Kind]int{model.KindImage: 2, model.KindAudio: 1}},
		{"json_counts_with_a_type_none_matched_still_count_the_others", []string{"door*", "--type", "font"},
			map[model.Kind]int{model.KindImage: 2, model.KindAudio: 1}},
		{"json_counts_keep_the_pack", []string{"click", "--pack", "psx-nature", "--type", "image"},
			map[model.Kind]int{model.KindAudio: 1}},
		{"json_counts_of_a_pack_alone_are_its_assets", []string{"--pack", psxKey, "--type", "model"},
			map[model.Kind]int{model.KindImage: 1, model.KindModel: 1, model.KindAudio: 1}},
		{"json_counts_hold_past_the_limit", []string{"door*", "--limit", "1"},
			map[model.Kind]int{model.KindImage: 2, model.KindAudio: 1}},
		{"json_with_no_match_counts_every_kind_0", []string{"dragon"}, map[model.Kind]int{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeSearchRoot(t, home)
			args := append([]string{"search", "--json", "--root", root}, c.args...)
			out, err := run(t, args...)
			if err != nil {
				t.Fatalf("burk %s: %v", strings.Join(args, " "), err)
			}
			var doc countsJSON
			if err := json.Unmarshal([]byte(out), &doc); err != nil {
				t.Fatalf("burk %s printed %q: %v", strings.Join(args, " "), out, err)
			}
			if len(doc.Counts) != 7 {
				t.Errorf("burk %s printed %q, want counts of exactly seven tab tags", strings.Join(args, " "), out)
			}
			for _, k := range []model.Kind{"image", "audio", "video", "model", "animation", "font", "other"} {
				if n := doc.Counts[string(k)]; n == nil || *n != c.want[k] {
					t.Errorf("burk %s printed\n%s\nwant counts %q: %d", strings.Join(args, " "), out, k, c.want[k])
				}
			}
			if i := slices.Index(c.args, "--type"); i >= 0 {
				if n := doc.Counts[c.args[i+1]]; n == nil || *n != doc.Total {
					t.Errorf("burk %s: total %d, want the count of its --type", strings.Join(args, " "), doc.Total)
				}
			}
		})
	}
}
