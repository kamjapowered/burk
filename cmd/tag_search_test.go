package cmd

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/domain/model"
	"burk/testkit"
)

func TestTagSearch(t *testing.T) {
	// each case tags with tags (each a burk tag argument list) on
	// writeLicenceRoot, after a first search so the index is warm, then runs
	// burk search with args: it must find exactly want.
	cases := []struct {
		name string
		tags [][]string
		args []string
		want []string
	}{
		{"a_pack_tag_matches_every_asset_of_the_pack_and_of_the_zips_nested_in_it",
			[][]string{{licKenney, "medieval"}}, []string{"medieval"}, kenneyAll},
		{"a_tag_matches_as_a_prefix_with_a_star",
			[][]string{{licKenney, "medieval"}}, []string{"medi*"}, kenneyAll},
		{"a_tag_matches_in_any_case",
			[][]string{{licKenney, "medieval"}}, []string{"MEDIEVAL"}, kenneyAll},
		{"an_asset_tag_matches_only_that_asset",
			[][]string{{doorID, "hud"}}, []string{"hud"}, []string{doorID}},
		{"a_tag_word_and_a_name_word_combine",
			[][]string{{licKenney, "medieval"}}, []string{"medieval", "door"}, []string{doorID}},
		{"a_tag_word_and_a_folder_word_combine",
			[][]string{{licKenney, "medieval"}}, []string{"medieval", "docs"}, []string{readmeID, notesID}},
		{"a_nested_pack_tag_does_not_apply_to_the_pack_around_it",
			[][]string{{licBonus, "hud"}}, []string{"hud"}, []string{termsID, clickID}},
		{"a_folder_pack_tag_does_not_apply_to_a_zip_in_the_folder",
			[][]string{{licSounds, "rainy"}}, []string{"rainy"}, []string{rainID, rainTxtID}},
		{"an_asset_tagged_and_in_a_tagged_pack_is_found_once",
			[][]string{{licPSX, "cozy"}, {mossID, "cozy"}}, []string{"cozy"}, []string{mossID, creditsID}},
		{"a_removed_tag_no_longer_matches",
			[][]string{{licKenney, "medieval", "ui"}, {licKenney, "medieval", "--remove"}}, []string{"medieval"}, []string{}},
		{"a_removed_tag_of_one_key_still_matches_through_another",
			[][]string{{licPSX, "cozy"}, {mossID, "cozy"}, {licPSX, "cozy", "--remove"}}, []string{"cozy"}, []string{mossID}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			searchIDs(t, root, "nothingmatchesthis")
			for _, args := range c.tags {
				tag(t, root, args...)
			}
			if got, want := searchIDs(t, root, c.args...), sorted(c.want...); !slices.Equal(got, want) {
				t.Errorf("burk search %s found %q, want %q", strings.Join(c.args, " "), got, want)
			}
		})
	}
	t.Run("a_tag_edit_takes_effect_on_the_very_next_search", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		if got := searchIDs(t, root, "medieval"); len(got) != 0 {
			t.Fatalf("burk search medieval before any tag found %q, want nothing", got)
		}
		tag(t, root, licKenney, "medieval")
		if got, want := searchIDs(t, root, "medieval"), sorted(kenneyAll...); !slices.Equal(got, want) {
			t.Errorf("burk search medieval right after burk tag found %q, want %q", got, want)
		}
		tag(t, root, licKenney, "medieval", "--remove")
		if got := searchIDs(t, root, "medieval"); len(got) != 0 {
			t.Errorf("burk search medieval right after burk tag --remove found %q, want nothing", got)
		}
	})
	t.Run("a_hand_edited_tags_json_takes_effect_on_the_next_search", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		searchIDs(t, root, "cozy")
		writeTags(t, home, `{"assets/psx-nature.zip": ["cozy"]}`)
		if got, want := searchIDs(t, root, "cozy"), sorted(mossID, creditsID); !slices.Equal(got, want) {
			t.Errorf("burk search cozy after tags.json was edited by hand found %q, want %q", got, want)
		}
		writeTags(t, home, `{}`)
		if got := searchIDs(t, root, "cozy"); len(got) != 0 {
			t.Errorf("burk search cozy after the tag was deleted by hand found %q, want nothing", got)
		}
	})
	t.Run("tags_survive_a_deleted_cache", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "medieval")
		tag(t, root, doorID, "hud")
		if err := os.RemoveAll(filepath.Join(home, ".cache", "burk")); err != nil {
			t.Fatal(err)
		}
		if got, want := searchIDs(t, root, "medieval"), sorted(kenneyAll...); !slices.Equal(got, want) {
			t.Errorf("burk search medieval after deleting the cache found %q, want %q (decisions/0002)", got, want)
		}
		if got := searchIDs(t, root, "--tag", "hud"); !slices.Equal(got, []string{doorID}) {
			t.Errorf("burk search --tag hud after deleting the cache found %q, want %q", got, doorID)
		}
		if out := info(t, root, doorID); !strings.HasSuffix(out, "\ntags  hud medieval\n") {
			t.Errorf("burk info %s after deleting the cache printed\n%s\nwant its tags hud medieval", doorID, out)
		}
	})
	t.Run("tags_survive_a_full_index", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "medieval")
		if out, err := run(t, "index", "--full", "--root", root); err != nil {
			t.Fatalf("burk index --full: %v\n%s", err, out)
		}
		if got, want := searchIDs(t, root, "medieval"), sorted(kenneyAll...); !slices.Equal(got, want) {
			t.Errorf("burk search medieval after burk index --full found %q, want %q", got, want)
		}
	})
	t.Run("a_pack_tag_applies_to_a_file_added_to_the_pack_later", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licSounds, "rainy")
		testkit.WriteFiles(t, filepath.Join(root, "sounds"), testkit.File{Path: "thunder.wav", Data: []byte("RIFF thunder")})
		want := sorted(rainID, rainTxtID, model.AssetID(licSounds+"!/thunder.wav"))
		if got := searchIDs(t, root, "rainy"); !slices.Equal(got, want) {
			t.Errorf("burk search rainy after thunder.wav was added found %q, want %q", got, want)
		}
	})
	t.Run("a_tag_of_a_locator_or_pack_no_longer_there_changes_nothing", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		writeTags(t, home, `{"assets/gone.zip": ["cozy"], "assets/kenney.zip!/gone.png": ["cozy"]}`)
		if got := searchIDs(t, root, "cozy"); len(got) != 0 {
			t.Errorf("burk search cozy found %q, want nothing: no asset there is tagged", got)
		}
	})
}

func TestSearchTagFilter(t *testing.T) {
	// each case tags door and moss ui, kenney.zip medieval, bonus.zip hud
	// and psx-nature docs, then runs burk search with args: it must find
	// exactly want.
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"tag_alone_lists_every_asset_with_that_tag",
			[]string{"--tag", "ui"}, []string{doorID, mossID}},
		{"tag_alone_takes_pack_tags_and_the_zips_nested_in_the_pack",
			[]string{"--tag", "medieval"}, kenneyAll},
		{"tag_is_read_in_any_case",
			[]string{"--tag", "UI"}, []string{doorID, mossID}},
		{"tag_matches_only_tags_not_a_name_or_folder_with_that_word",
			[]string{"--tag", "docs"}, []string{mossID, creditsID}},
		{"tag_matches_a_whole_tag_not_a_prefix",
			[]string{"--tag", "med"}, []string{}},
		{"tag_combines_with_terms",
			[]string{"moss", "--tag", "ui"}, []string{mossID}},
		{"tag_combines_with_a_prefix_term",
			[]string{"read*", "--tag", "medieval"}, []string{readmeID}},
		{"tag_combines_with_type",
			[]string{"--tag", "medieval", "--type", "audio"}, []string{clickID}},
		{"tag_combines_with_pack",
			[]string{"--tag", "ui", "--pack", "psx-nature"}, []string{mossID}},
		{"tag_combines_with_pack_and_the_zips_nested_in_it",
			[]string{"--tag", "hud", "--pack", "kenney"}, []string{termsID, clickID}},
		{"tag_terms_type_and_pack_all_combine",
			[]string{"click", "--tag", "medieval", "--type", "audio", "--pack", "kenney"}, []string{clickID}},
		{"a_tag_nobody_gave_finds_nothing",
			[]string{"--tag", "spooky"}, []string{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			tag(t, root, doorID, "ui")
			tag(t, root, mossID, "ui")
			tag(t, root, licKenney, "medieval")
			tag(t, root, licBonus, "hud")
			tag(t, root, licPSX, "docs")
			if got, want := searchIDs(t, root, c.args...), sorted(c.want...); !slices.Equal(got, want) {
				t.Errorf("burk search %s found %q, want %q", strings.Join(c.args, " "), got, want)
			}
		})
	}
	t.Run("tag_alone_prints_the_usual_search_lines", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, doorID, "ui")
		out, err := run(t, "search", "--tag", "ui", "--root", root)
		if err != nil {
			t.Fatalf("burk search --tag ui: %v", err)
		}
		if want := doorID + "  image  -  kenney  Sprites/door.png\n"; out != want {
			t.Errorf("burk search --tag ui printed\n%s\nwant\n%s", out, want)
		}
	})
	errCases := []struct {
		name string
		args []string
		want []string
	}{
		{"a_tag_that_is_not_one_word_is_an_error_naming_it",
			[]string{"--tag", "sci-fi"}, []string{"--tag", `"sci-fi"`}},
		{"an_empty_tag_with_no_terms_still_needs_a_word",
			[]string{"--tag", ""}, []string{"burk search"}},
		{"no_terms_and_no_tag_still_needs_a_word",
			[]string{}, []string{"burk search"}},
	}
	for _, c := range errCases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			out, err := run(t, append(append([]string{"search"}, c.args...), "--root", root)...)
			if err == nil {
				t.Fatalf("burk search %s succeeded, printing %q; want an error", strings.Join(c.args, " "), out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk search %s said %q, want it to say %s", strings.Join(c.args, " "), err, w)
				}
			}
		})
	}
}

func TestInfoTags(t *testing.T) {
	// each case tags with tags on writeLicenceRoot, then runs burk info arg:
	// its output must end with want.
	cases := []struct {
		name string
		tags [][]string
		arg  string
		want string
	}{
		{"info_of_an_asset_shows_its_own_tags_and_its_packs_in_one_sorted_line",
			[][]string{{licKenney, "medieval"}, {doorID, "ui", "hud"}}, doorID, "\ntags  hud medieval ui\n"},
		{"info_of_an_asset_in_a_nested_zip_shows_the_tags_of_every_pack_around_it",
			[][]string{{licKenney, "medieval"}, {licBonus, "hud"}}, clickID, "\ntags  hud medieval\n"},
		{"info_of_an_asset_shows_a_word_its_pack_shares_once",
			[][]string{{licPSX, "cozy"}, {mossID, "cozy"}}, mossID, "\ntags  cozy\n"},
		{"info_of_a_pack_shows_its_tags_after_its_assets",
			[][]string{{licKenney, "ui", "medieval"}}, licKenney,
			"\nassets  4: image 1, other 3\ntags  medieval ui\nlicence  not confirmed\ncandidate  License.txt\ncandidate  Docs/readme.md\n"},
		{"info_of_a_nested_pack_shows_only_its_own_tags",
			[][]string{{licKenney, "medieval"}, {licBonus, "hud"}}, licBonus,
			"\nassets  2: audio 1, other 1\ntags  hud\nlicence  not confirmed\ncandidate  terms.pdf\n"},
		{"info_of_a_pack_shows_not_the_tags_of_its_assets",
			[][]string{{doorID, "ui"}}, licKenney,
			"\nassets  4: image 1, other 3\nlicence  not confirmed\ncandidate  License.txt\ncandidate  Docs/readme.md\n"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			for _, args := range c.tags {
				tag(t, root, args...)
			}
			if out := info(t, root, c.arg); !strings.HasSuffix(out, c.want) {
				t.Errorf("burk info %s printed\n%s\nwant it to end with%s", c.arg, out, c.want)
			}
		})
	}
	t.Run("info_of_an_untagged_asset_has_no_tags_line", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licPSX, "cozy")
		if out := info(t, root, doorID); strings.Contains(out, "tags") {
			t.Errorf("burk info %s of an untagged asset printed\n%s\nwant no tags line", doorID, out)
		}
	})
	t.Run("info_json_holds_the_tags_and_an_empty_list_when_there_are_none", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "medieval")
		tag(t, root, doorID, "ui")
		read := func(arg, field string) []string {
			out := info(t, root, arg, "--json")
			var doc map[string]map[string]json.RawMessage
			if err := json.Unmarshal([]byte(out), &doc); err != nil {
				t.Fatalf("burk info %s --json printed %q: %v", arg, out, err)
			}
			raw, ok := doc[field]["tags"]
			if !ok {
				t.Fatalf("burk info %s --json printed\n%s\nwant %s.tags", arg, out, field)
			}
			var tags []string
			if err := json.Unmarshal(raw, &tags); err != nil || tags == nil {
				t.Fatalf("burk info %s --json held %s.tags %s, want a list", arg, field, raw)
			}
			return tags
		}
		for _, c := range []struct {
			arg, field string
			want       []string
		}{
			{doorID, "asset", []string{"medieval", "ui"}},
			{licenseID, "asset", []string{"medieval"}},
			{mossID, "asset", []string{}},
			{licKenney, "pack", []string{"medieval"}},
			{licPSX, "pack", []string{}},
		} {
			if got := read(c.arg, c.field); !slices.Equal(got, c.want) {
				t.Errorf("burk info %s --json held %s.tags %q, want %q", c.arg, c.field, got, c.want)
			}
		}
	})
}
