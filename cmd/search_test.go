package cmd

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/domain/model"
	"burk/testkit"
)

// writeSearchRoot builds <home>/assets and returns it:
//
//	assets/kenney.zip              zip     Audio/footstep_grass.ogg (0.5s), Audio/footstep-stone.ogg (1s),
//	                                       Audio/door_open.ogg (0.25s), Audio/click.ogg (0.1s),
//	                                       Sprites/Forest/tree.png (16×16), Sprites/door_open.png (8×8),
//	                                       Sprites/doorway.png (8×16), Sprites/trapdoor.png (4×4),
//	                                       Fonts/blocky.ttf
//	assets/psx-nature.zip          zip     Textures/moss.png (2×2), Models/pine.glb, Audio/click.ogg
//	assets/sounds                  folder  rain.wav (1s)
//	assets/sounds/old/kenney.zip   zip     click.ogg: a second pack named kenney
func writeSearchRoot(t *testing.T, home string) string {
	t.Helper()
	root := filepath.Join(home, "assets")
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"), kenneySearchFiles(t)...)
	testkit.WriteZip(t, filepath.Join(root, "psx-nature.zip"),
		testkit.File{Path: "Textures/moss.png", Data: testkit.PNG(t, 2, 2)},
		testkit.File{Path: "Models/pine.glb", Data: []byte("glTF pine")},
		testkit.File{Path: "Audio/click.ogg", Data: testkit.OggVorbis(44100, 1, 4410)},
	)
	testkit.WriteFiles(t, filepath.Join(root, "sounds"),
		testkit.File{Path: "rain.wav", Data: testkit.WAV(8000, 1, 16, 8000)})
	testkit.WriteZip(t, filepath.Join(root, "sounds", "old", "kenney.zip"),
		testkit.File{Path: "click.ogg", Data: testkit.OggVorbis(44100, 1, 4410)})
	return root
}

// kenneySearchFiles are assets/kenney.zip's files.
func kenneySearchFiles(t *testing.T) []testkit.File {
	return []testkit.File{
		{Path: "Audio/footstep_grass.ogg", Data: testkit.OggVorbis(44100, 1, 22050)},
		{Path: "Audio/footstep-stone.ogg", Data: testkit.OggVorbis(44100, 1, 44100)},
		{Path: "Audio/door_open.ogg", Data: testkit.OggVorbis(44100, 1, 11025)},
		{Path: "Audio/click.ogg", Data: testkit.OggVorbis(44100, 1, 4410)},
		{Path: "Sprites/Forest/tree.png", Data: testkit.PNG(t, 16, 16)},
		{Path: "Sprites/door_open.png", Data: testkit.PNG(t, 8, 8)},
		{Path: "Sprites/doorway.png", Data: testkit.PNG(t, 8, 16)},
		{Path: "Sprites/trapdoor.png", Data: testkit.PNG(t, 4, 4)},
		{Path: "Fonts/blocky.ttf", Data: []byte("ttf, not probed")},
	}
}

// the packs of writeSearchRoot, by key.
const (
	kenneyKey = "assets/kenney.zip"
	psxKey    = "assets/psx-nature.zip"
	oldKey    = "assets/sounds/old/kenney.zip"
)

// idOf is the id of the asset at path in the pack key.
func idOf(key, path string) string {
	return model.AssetID(key + "!/" + path)
}

// idsOf returns the ids of the assets at key!/path, sorted.
func idsOf(locators ...string) []string {
	var ids []string
	for _, l := range locators {
		key, path, _ := strings.Cut(l, "!/")
		ids = append(ids, idOf(key, path))
	}
	slices.Sort(ids)
	return ids
}

// hitIDs returns the first field of each line of burk search's output,
// sorted: the ids of its hits.
func hitIDs(out string) []string {
	var ids []string
	for _, l := range lines(out) {
		ids = append(ids, strings.SplitN(l, "  ", 2)[0])
	}
	slices.Sort(ids)
	return ids
}

// searchJSON is burk search --json's document.
type searchJSON struct {
	Total int `json:"total"`
	Hits  []struct {
		ID         string `json:"id"`
		Kind       string `json:"kind"`
		Pack       string `json:"pack"`
		PackName   string `json:"pack_name"`
		Path       string `json:"path"`
		Size       int64  `json:"size"`
		Width      int    `json:"width"`
		Height     int    `json:"height"`
		DurationMS int64  `json:"duration_ms"`
	} `json:"hits"`
}

func TestSearch(t *testing.T) {
	// each case runs burk search with its args on writeSearchRoot, and wants
	// exactly the assets at its locators, in any order.
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"a_name_matches", []string{"blocky"}, []string{kenneyKey + "!/Fonts/blocky.ttf"}},
		{"underscore_splits_words", []string{"grass"}, []string{kenneyKey + "!/Audio/footstep_grass.ogg"}},
		{"hyphen_splits_words", []string{"stone"}, []string{kenneyKey + "!/Audio/footstep-stone.ogg"}},
		{"a_word_matches_whole_words_only", []string{"door"},
			[]string{kenneyKey + "!/Audio/door_open.ogg", kenneyKey + "!/Sprites/door_open.png"}},
		{"a_star_makes_a_term_a_prefix", []string{"door*"},
			[]string{kenneyKey + "!/Audio/door_open.ogg", kenneyKey + "!/Sprites/door_open.png", kenneyKey + "!/Sprites/doorway.png"}},
		{"a_prefix_without_its_star_matches_nothing", []string{"foot"}, nil},
		{"a_folder_matches", []string{"forest"}, []string{kenneyKey + "!/Sprites/Forest/tree.png"}},
		{"a_pack_name_matches", []string{"psx"},
			[]string{psxKey + "!/Textures/moss.png", psxKey + "!/Models/pine.glb", psxKey + "!/Audio/click.ogg"}},
		{"every_term_must_match", []string{"door", "sprites"}, []string{kenneyKey + "!/Sprites/door_open.png"}},
		{"terms_in_one_argument_are_split_the_same", []string{"door sprites"}, []string{kenneyKey + "!/Sprites/door_open.png"}},
		{"case_does_not_matter", []string{"TREE"}, []string{kenneyKey + "!/Sprites/Forest/tree.png"}},
		{"a_term_with_an_underscore_is_its_words", []string{"footstep_grass"}, []string{kenneyKey + "!/Audio/footstep_grass.ogg"}},
		{"a_term_with_a_hyphen_is_its_words_not_fts_syntax", []string{"footstep-stone"}, []string{kenneyKey + "!/Audio/footstep-stone.ogg"}},
		{"a_quote_is_not_fts_syntax", []string{`door"`},
			[]string{kenneyKey + "!/Audio/door_open.ogg", kenneyKey + "!/Sprites/door_open.png"}},
		{"parentheses_are_not_fts_syntax", []string{"(tree)"}, []string{kenneyKey + "!/Sprites/Forest/tree.png"}},
		{"nested_zips_and_folders_are_searched", []string{"click"},
			[]string{kenneyKey + "!/Audio/click.ogg", psxKey + "!/Audio/click.ogg", oldKey + "!/click.ogg"}},
		{"no_match_prints_nothing", []string{"dragon"}, nil},
		{"type_keeps_one_kind", []string{"door*", "--type", "audio"}, []string{kenneyKey + "!/Audio/door_open.ogg"}},
		{"pack_by_name_keeps_one_pack", []string{"click", "--pack", "psx-nature"}, []string{psxKey + "!/Audio/click.ogg"}},
		{"pack_by_key_keeps_one_pack", []string{"click", "--pack", oldKey}, []string{oldKey + "!/click.ogg"}},
		{"type_and_pack_together", []string{"door*", "--pack", kenneyKey, "--type", "image"},
			[]string{kenneyKey + "!/Sprites/door_open.png", kenneyKey + "!/Sprites/doorway.png"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeSearchRoot(t, home)
			args := append([]string{"search", "--root", root}, c.args...)
			out, stderr, err := runBoth(t, args...)
			if err != nil {
				t.Fatalf("burk %s: %v\n%s", strings.Join(args, " "), err, stderr)
			}
			if got, want := hitIDs(out), idsOf(c.want...); !slices.Equal(got, want) {
				t.Errorf("burk %s printed\n%s\nwant the ids %q of\n%s", strings.Join(args, " "), out, want, strings.Join(c.want, "\n"))
			}
		})
	}
}

func TestSearchOutput(t *testing.T) {
	t.Run("a_hit_is_one_line_of_id_kind_meta_pack_name_path", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		for _, c := range []struct {
			term, path, kind, meta string
		}{
			{"grass", "Audio/footstep_grass.ogg", "audio", "0.5s"},
			{"forest", "Sprites/Forest/tree.png", "image", "16x16"},
			{"blocky", "Fonts/blocky.ttf", "font", "-"},
		} {
			out, err := run(t, "search", c.term, "--root", root)
			if err != nil {
				t.Fatalf("burk search %s: %v", c.term, err)
			}
			want := fmt.Sprintf("%s  %s  %s  kenney  %s\n", idOf(kenneyKey, c.path), c.kind, c.meta, c.path)
			if out != want {
				t.Errorf("burk search %s printed %q, want %q", c.term, out, want)
			}
		}
	})
	t.Run("limit_prints_that_many_hits_then_how_many_more", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		out, err := run(t, "search", "door*", "--limit", "2", "--root", root)
		if err != nil {
			t.Fatalf("burk search door* --limit 2: %v", err)
		}
		got := lines(out)
		all := idsOf(kenneyKey+"!/Audio/door_open.ogg", kenneyKey+"!/Sprites/door_open.png", kenneyKey+"!/Sprites/doorway.png")
		if len(got) != 3 || got[2] != "1 more: --limit 3 lists all" {
			t.Fatalf("burk search door* --limit 2 printed\n%s\nwant 2 hits then \"1 more: --limit 3 lists all\"", out)
		}
		for _, l := range got[:2] {
			if id := strings.SplitN(l, "  ", 2)[0]; !slices.Contains(all, id) {
				t.Errorf("burk search door* --limit 2 printed %q, not one of the door* hits %q", l, all)
			}
		}
	})
	t.Run("json_holds_the_same_hits_with_pack_key_and_name", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		out, err := run(t, "search", "door*", "--json", "--root", root)
		if err != nil {
			t.Fatalf("burk search door* --json: %v", err)
		}
		var doc searchJSON
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("burk search --json printed %q: %v", out, err)
		}
		want := map[string]string{
			idOf(kenneyKey, "Audio/door_open.ogg"):   "audio 0x0 250 Audio/door_open.ogg",
			idOf(kenneyKey, "Sprites/door_open.png"): "image 8x8 0 Sprites/door_open.png",
			idOf(kenneyKey, "Sprites/doorway.png"):   "image 8x16 0 Sprites/doorway.png",
		}
		if doc.Total != 3 || len(doc.Hits) != 3 {
			t.Fatalf("burk search door* --json printed\n%s\nwant a total of 3 and 3 hits", out)
		}
		for _, h := range doc.Hits {
			got := fmt.Sprintf("%s %dx%d %d %s", h.Kind, h.Width, h.Height, h.DurationMS, h.Path)
			if want[h.ID] != got || h.Pack != kenneyKey || h.PackName != "kenney" || h.Size == 0 {
				t.Errorf("burk search --json held the hit %+v, want %s %q in pack %s named kenney, with its size", h, h.ID, want[h.ID], kenneyKey)
			}
		}
	})
	t.Run("json_with_a_limit_holds_the_total_of_every_hit", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		out, err := run(t, "search", "door*", "--json", "--limit", "1", "--root", root)
		if err != nil {
			t.Fatalf("burk search door* --json --limit 1: %v", err)
		}
		var doc searchJSON
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("burk search --json printed %q: %v", out, err)
		}
		if doc.Total != 3 || len(doc.Hits) != 1 {
			t.Errorf("burk search door* --json --limit 1 held a total of %d and %d hits, want 3 and 1", doc.Total, len(doc.Hits))
		}
	})
	t.Run("json_with_no_match_is_a_total_of_0", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		out, err := run(t, "search", "dragon", "--json", "--root", root)
		if err != nil {
			t.Fatalf("burk search dragon --json: %v", err)
		}
		var doc searchJSON
		if err := json.Unmarshal([]byte(out), &doc); err != nil || doc.Total != 0 || len(doc.Hits) != 0 {
			t.Errorf("burk search dragon --json printed %q (%v), want a total of 0 and no hits", out, err)
		}
	})
}

func TestSearchErrors(t *testing.T) {
	// each case runs burk search with its args on writeSearchRoot: it must
	// fail, print nothing on stdout, and say each of want.
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"pack_matching_several_packs_is_an_error_listing_their_keys",
			[]string{"click", "--pack", "kenney"}, []string{kenneyKey, oldKey, "--pack"}},
		{"an_unknown_pack_says_to_run_burk_packs",
			[]string{"click", "--pack", "dragons"}, []string{"dragons", "burk packs"}},
		{"an_unknown_type_lists_the_kinds",
			[]string{"click", "--type", "sound"}, []string{"sound", "image", "audio", "video", "font", "model", "animation", "archive", "other"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeSearchRoot(t, home)
			args := append([]string{"search", "--root", root}, c.args...)
			out, err := run(t, args...)
			if err == nil {
				t.Fatalf("burk %s succeeded, printing %q; want an error", strings.Join(args, " "), out)
			}
			if out != "" {
				t.Errorf("burk %s printed %q on stdout, want nothing", strings.Join(args, " "), out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk %s said %q, want it to say %s", strings.Join(args, " "), err, w)
				}
			}
		})
	}
}

func TestSearchRefreshes(t *testing.T) {
	t.Run("search_refreshes_the_index_first", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		if _, err := run(t, "search", "footstep", "--root", root); err != nil {
			t.Fatalf("burk search footstep: %v", err)
		}
		testkit.WriteZip(t, filepath.Join(root, "new.zip"),
			testkit.File{Path: "footstep_sand.ogg", Data: testkit.OggVorbis(44100, 1, 4410)})
		if err := os.Remove(filepath.Join(root, "kenney.zip")); err != nil {
			t.Fatal(err)
		}
		out, stderr, err := runBoth(t, "search", "footstep", "--root", root)
		if err != nil {
			t.Fatalf("burk search footstep: %v", err)
		}
		if got, want := hitIDs(out), idsOf("assets/new.zip!/footstep_sand.ogg"); !slices.Equal(got, want) {
			t.Errorf("burk search footstep after adding new.zip and removing kenney.zip printed\n%s\nwant only new.zip's footstep_sand.ogg (decisions/0004)", out)
		}
		if !strings.Contains(stderr, "assets/new.zip") {
			t.Errorf("burk search said %q on stderr, want it to name the pack it indexed, assets/new.zip", stderr)
		}
	})
	t.Run("an_unchanged_refresh_says_nothing_on_stderr", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		if _, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v", err)
		}
		_, stderr, err := runBoth(t, "search", "footstep", "--root", root)
		if err != nil {
			t.Fatalf("burk search footstep: %v", err)
		}
		if stderr != "" {
			t.Errorf("burk search on an unchanged collection said %q on stderr, want nothing", stderr)
		}
	})
}
