package cmd

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/testkit"
)

// hitOrder returns the first field of each line of burk search's output, in
// the order printed.
func hitOrder(out string) []string {
	var ids []string
	for _, l := range lines(out) {
		ids = append(ids, strings.SplitN(l, "  ", 2)[0])
	}
	return ids
}

func TestSearchOrder(t *testing.T) {
	// each zip lists its files against the order wanted, so the order of
	// insertion cannot pass for the order of the search.
	home := isolate(t)
	root := filepath.Join(home, "assets")
	testkit.WriteZip(t, filepath.Join(root, "order.zip"),
		testkit.File{Path: "Long Wooden Old/door_big_old_wooden_frame.png", Data: testkit.PNG(t, 1, 1)},
		testkit.File{Path: "door.png", Data: testkit.PNG(t, 1, 1)},
		testkit.File{Path: "y/rock.png", Data: testkit.PNG(t, 1, 1)},
		testkit.File{Path: "x/rock.png", Data: testkit.PNG(t, 1, 1)},
	)
	// dd's stone.png has the smaller id, cc the smaller key, and cc is
	// written first: only the id puts dd first.
	testkit.WriteZip(t, filepath.Join(root, "cc.zip"), testkit.File{Path: "stone.png", Data: testkit.PNG(t, 1, 1)})
	testkit.WriteZip(t, filepath.Join(root, "dd.zip"), testkit.File{Path: "stone.png", Data: testkit.PNG(t, 1, 1)})
	byID := idsOf("assets/cc.zip!/stone.png", "assets/dd.zip!/stone.png")
	cases := []struct {
		name string
		term string
		want []string
	}{
		{"a_better_fts_rank_comes_first", "door",
			[]string{idOf("assets/order.zip", "door.png"), idOf("assets/order.zip", "Long Wooden Old/door_big_old_wooden_frame.png")}},
		{"an_equal_rank_is_sorted_by_path", "rock",
			[]string{idOf("assets/order.zip", "x/rock.png"), idOf("assets/order.zip", "y/rock.png")}},
		{"an_equal_rank_and_path_is_sorted_by_id", "stone", byID},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			out, err := run(t, "search", c.term, "--root", root)
			if err != nil {
				t.Fatalf("burk search %s: %v", c.term, err)
			}
			if got := hitOrder(out); !slices.Equal(got, c.want) {
				t.Errorf("burk search %s printed\n%s\nwant the ids in the order %q", c.term, out, c.want)
			}
		})
	}
}

func TestSearchArguments(t *testing.T) {
	// each case runs burk search with its args on writeSearchRoot and must
	// fail, printing nothing, saying want.
	cases := []struct {
		name string
		args []string
		want string
	}{
		{"a_star_alone_is_no_word", []string{"*"}, "word"},
		{"a_hyphen_alone_is_no_word", []string{"-"}, "word"},
		{"an_empty_term_is_no_word", []string{""}, "word"},
		{"no_term_is_no_word", nil, "word"},
		{"a_limit_of_0_is_an_error", []string{"door", "--limit", "0"}, "--limit"},
		{"a_negative_limit_is_an_error", []string{"door", "--limit=-3"}, "--limit"},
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
			if out != "" || !strings.Contains(err.Error(), c.want) {
				t.Errorf("burk %s printed %q and said %q, want nothing and %s", strings.Join(args, " "), out, err, c.want)
			}
		})
	}
}

func TestSearchWords(t *testing.T) {
	// fts syntax in a term is words like any other: every word must match,
	// and nothing is an error.
	home := isolate(t)
	root := filepath.Join(home, "assets")
	near := "assets/words.zip!/Sprites/near_door_open.png"
	not := "assets/words.zip!/Sprites/not_door.png"
	path := "assets/words.zip!/Sprites/path_door_or_tree.png"
	testkit.WriteZip(t, filepath.Join(root, "words.zip"),
		testkit.File{Path: "Sprites/near_door_open.png", Data: testkit.PNG(t, 1, 1)},
		testkit.File{Path: "Sprites/not_door.png", Data: testkit.PNG(t, 1, 1)},
		testkit.File{Path: "Sprites/path_door_or_tree.png", Data: testkit.PNG(t, 1, 1)},
		testkit.File{Path: "Audio/footstep_grass.ogg", Data: testkit.OggVorbis(44100, 1, 4410)},
	)
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"a_star_inside_a_word_splits_it_and_is_no_prefix", []string{"foot*grass"}, nil},
		{"near_is_a_word", []string{"NEAR(door open)"}, []string{near}},
		{"or_is_a_word", []string{"door", "OR", "tree"}, []string{path}},
		{"not_is_a_word", []string{"NOT", "door"}, []string{not}},
		{"a_caret_is_not_syntax", []string{"^door"}, []string{near, not, path}},
		{"a_column_filter_is_two_words", []string{"path:door"}, []string{path}},
		{"a_column_set_filter_is_two_words", []string{"{path}:door"}, []string{path}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			args := append([]string{"search", "--root", root}, c.args...)
			out, err := run(t, args...)
			if err != nil {
				t.Fatalf("burk %s: %v", strings.Join(args, " "), err)
			}
			if got, want := hitIDs(out), idsOf(c.want...); !slices.Equal(got, want) {
				t.Errorf("burk %s printed\n%s\nwant the ids %q of\n%s", strings.Join(args, " "), out, want, strings.Join(c.want, "\n"))
			}
		})
	}
}

func TestSearchNestedPack(t *testing.T) {
	t.Run("pack_of_a_parent_zip_leaves_out_the_zips_inside_it", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		inner := testkit.ZipBytes(t, testkit.File{Path: "click.ogg", Data: testkit.OggVorbis(44100, 1, 4410)})
		testkit.WriteZip(t, filepath.Join(root, "parent.zip"),
			testkit.File{Path: "click.ogg", Data: testkit.OggVorbis(44100, 1, 4410)},
			testkit.File{Path: "Inner/inner.zip", Data: inner},
		)
		out, err := run(t, "search", "click", "--pack", "assets/parent.zip", "--root", root)
		if err != nil {
			t.Fatalf("burk search click --pack assets/parent.zip: %v", err)
		}
		if got, want := hitIDs(out), idsOf("assets/parent.zip!/click.ogg"); !slices.Equal(got, want) {
			t.Errorf("burk search click --pack assets/parent.zip printed\n%s\nwant only parent.zip's own click.ogg, not inner.zip's", out)
		}
		all, err := run(t, "search", "click", "--root", root)
		if err != nil || len(lines(all)) != 2 {
			t.Errorf("burk search click printed\n%s\n(%v), want both click.ogg: the nested zip must be indexed for the check to mean anything", all, err)
		}
	})
}
