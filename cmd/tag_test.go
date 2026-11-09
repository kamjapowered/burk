package cmd

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"burk/domain/model"
	"burk/testkit"
)

// the assets of writeLicenceRoot used by the tag tests, by id.
var (
	doorID    = model.AssetID(licKenney + "!/Sprites/door.png")
	licenseID = model.AssetID(licKenney + "!/License.txt")
	readmeID  = model.AssetID(licKenney + "!/Docs/readme.md")
	notesID   = model.AssetID(licKenney + "!/Docs/notes.txt")
	termsID   = model.AssetID(licBonus + "!/terms.pdf")
	clickID   = model.AssetID(licBonus + "!/click.ogg")
	mossID    = model.AssetID(licPSX + "!/Textures/moss.png")
	creditsID = model.AssetID(licPSX + "!/CREDITS.md")
	rainID    = model.AssetID(licSounds + "!/rain.wav")
	rainTxtID = model.AssetID(licSounds + "!/credits.txt")
)

// kenneyAll are the ids of every asset of kenney.zip and of bonus.zip
// nested in it.
var kenneyAll = []string{doorID, licenseID, readmeID, notesID, termsID, clickID}

// tagsPath is where burk keeps tags.json under the temp home.
func tagsPath(home string) string {
	return filepath.Join(home, ".config", "burk", "tags.json")
}

// tagsFile returns tags.json under the temp home, "" when there is none.
func tagsFile(t *testing.T, home string) string {
	t.Helper()
	data, err := os.ReadFile(tagsPath(home))
	if errors.Is(err, fs.ErrNotExist) {
		return ""
	}
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// writeTags writes json as tags.json under the temp home, as the owner
// editing it by hand.
func writeTags(t *testing.T, home, json string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(tagsPath(home)), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(tagsPath(home), []byte(json), 0o644); err != nil {
		t.Fatal(err)
	}
}

// tag runs burk tag with args on root and fails t when it fails.
func tag(t *testing.T, root string, args ...string) string {
	t.Helper()
	out, stderr, err := runBoth(t, append(append([]string{"tag"}, args...), "--root", root)...)
	if err != nil {
		t.Fatalf("burk tag %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	return out
}

// searchIDs runs burk search --json with args on root and returns the ids
// of every hit, sorted.
func searchIDs(t *testing.T, root string, args ...string) []string {
	t.Helper()
	args = append(append([]string{"search"}, args...), "--json", "--limit", "1000", "--root", root)
	out, stderr, err := runBoth(t, args...)
	if err != nil {
		t.Fatalf("burk %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	var doc struct {
		Hits []struct {
			ID string `json:"id"`
		} `json:"hits"`
	}
	if err := json.Unmarshal([]byte(out), &doc); err != nil {
		t.Fatalf("burk %s printed %q: %v", strings.Join(args, " "), out, err)
	}
	ids := []string{}
	for _, h := range doc.Hits {
		ids = append(ids, h.ID)
	}
	slices.Sort(ids)
	return ids
}

// sorted returns ids sorted, as searchIDs returns them.
func sorted(ids ...string) []string {
	out := append([]string{}, ids...)
	slices.Sort(out)
	return out
}

// info runs burk info with args on root and fails t when it fails.
func info(t *testing.T, root string, args ...string) string {
	t.Helper()
	out, stderr, err := runBoth(t, append(append([]string{"info"}, args...), "--root", root)...)
	if err != nil {
		t.Fatalf("burk info %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	return out
}

func TestTag(t *testing.T) {
	t.Run("tag_of_a_pack_writes_tags_json_keyed_by_pack_key", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		out := tag(t, root, licKenney, "medieval", "ui")
		if want := "key  assets/kenney.zip\ntags  medieval ui\n"; out != want {
			t.Errorf("burk tag printed\n%s\nwant\n%s", out, want)
		}
		want := "{\n  \"assets/kenney.zip\": [\n    \"medieval\",\n    \"ui\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("tag_of_an_asset_id_writes_tags_json_keyed_by_its_locator", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		out := tag(t, root, doorID, "ui")
		want := "id  " + doorID + "\nlocator  assets/kenney.zip!/Sprites/door.png\ntags  ui\n"
		if out != want {
			t.Errorf("burk tag %s printed\n%s\nwant\n%s", doorID, out, want)
		}
		wantJSON := "{\n  \"assets/kenney.zip!/Sprites/door.png\": [\n    \"ui\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != wantJSON {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, wantJSON)
		}
	})
	t.Run("a_pack_name_is_as_good_as_its_key", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, "psx-nature", "cozy")
		want := "{\n  \"assets/psx-nature.zip\": [\n    \"cozy\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("a_nested_pack_is_tagged_by_its_own_key", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licBonus, "hud")
		want := "{\n  \"assets/kenney.zip!/Extra/bonus.zip\": [\n    \"hud\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("words_are_lower_cased_sorted_and_de_duplicated", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		out := tag(t, root, licKenney, "UI", "medieval", "ui", "Cozy")
		if want := "key  assets/kenney.zip\ntags  cozy medieval ui\n"; out != want {
			t.Errorf("burk tag printed\n%s\nwant\n%s", out, want)
		}
		want := "{\n  \"assets/kenney.zip\": [\n    \"cozy\",\n    \"medieval\",\n    \"ui\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("tagging_again_adds_to_the_words_and_keeps_the_other_keys", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "ui")
		tag(t, root, licPSX, "cozy")
		out := tag(t, root, licKenney, "medieval")
		if want := "key  assets/kenney.zip\ntags  medieval ui\n"; out != want {
			t.Errorf("burk tag printed\n%s\nwant every word of the pack after the change:\n%s", out, want)
		}
		want := `{
  "assets/kenney.zip": [
    "medieval",
    "ui"
  ],
  "assets/psx-nature.zip": [
    "cozy"
  ]
}
`
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("a_word_already_there_is_neither_added_twice_nor_an_error", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "ui")
		before := tagsFile(t, home)
		out := tag(t, root, licKenney, "ui")
		if want := "key  assets/kenney.zip\ntags  ui\n"; out != want {
			t.Errorf("burk tag printed\n%s\nwant\n%s", out, want)
		}
		if after := tagsFile(t, home); after != before {
			t.Errorf("tagging ui again changed tags.json from\n%s\nto\n%s", before, after)
		}
	})
	t.Run("remove_removes_the_words_and_keeps_the_rest", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "cozy", "medieval", "ui")
		out := tag(t, root, licKenney, "ui", "--remove")
		if want := "key  assets/kenney.zip\ntags  cozy medieval\n"; out != want {
			t.Errorf("burk tag --remove printed\n%s\nwant\n%s", out, want)
		}
		want := "{\n  \"assets/kenney.zip\": [\n    \"cozy\",\n    \"medieval\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("remove_takes_a_word_in_any_case", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "medieval", "ui")
		tag(t, root, licKenney, "UI", "--remove")
		want := "{\n  \"assets/kenney.zip\": [\n    \"medieval\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("removing_the_last_word_removes_the_key_and_its_tags_line", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "ui")
		tag(t, root, licPSX, "cozy")
		out := tag(t, root, licKenney, "ui", "--remove")
		if want := "key  assets/kenney.zip\n"; out != want {
			t.Errorf("burk tag --remove of the last word printed\n%s\nwant\n%s", out, want)
		}
		want := "{\n  \"assets/psx-nature.zip\": [\n    \"cozy\"\n  ]\n}\n"
		if got := tagsFile(t, home); got != want {
			t.Errorf("tags.json holds\n%s\nwant no key with no words:\n%s", got, want)
		}
	})
	t.Run("removing_every_word_leaves_an_empty_object", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, doorID, "ui")
		out := tag(t, root, doorID, "ui", "--remove")
		if want := "id  " + doorID + "\nlocator  assets/kenney.zip!/Sprites/door.png\n"; out != want {
			t.Errorf("burk tag --remove printed\n%s\nwant\n%s", out, want)
		}
		if got := tagsFile(t, home); got != "{}\n" {
			t.Errorf("tags.json holds\n%s\nwant {}", got)
		}
	})
	t.Run("tags_json_honours_xdg_config_home", func(t *testing.T) {
		home := isolate(t)
		xdg := filepath.Join(home, "xdg")
		t.Setenv("XDG_CONFIG_HOME", xdg)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "ui")
		if _, err := os.Stat(filepath.Join(xdg, "burk", "tags.json")); err != nil {
			t.Errorf("no tags.json under $XDG_CONFIG_HOME/burk: %v", err)
		}
		if got := tagsFile(t, home); got != "" {
			t.Errorf("tags.json written under ~/.config too, want only under $XDG_CONFIG_HOME")
		}
	})
	t.Run("tag_refreshes_the_index_first", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "ui")
		testkit.WriteFiles(t, filepath.Join(root, "sounds"), testkit.File{Path: "thunder.wav", Data: []byte("RIFF thunder")})
		id := model.AssetID(licSounds + "!/thunder.wav")
		tag(t, root, id, "storm")
		if got := tagsFile(t, home); !strings.Contains(got, `"assets/sounds!/thunder.wav"`) {
			t.Errorf("tags.json holds\n%s\nwant thunder.wav, a file added since the last command (decisions/0004)", got)
		}
	})
	t.Run("concurrent_tag_runs_all_land_in_tags_json", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		tag(t, root, licKenney, "ui") // the index exists before the runs race
		words := []string{"alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel"}
		var wg sync.WaitGroup
		errs := make([]error, len(words))
		for i, w := range words {
			wg.Go(func() {
				target := licKenney
				if i%2 == 1 {
					target = doorID
				}
				_, stderr, err := runBoth(t, "tag", target, w, "--root", root)
				if err != nil {
					errs[i] = fmt.Errorf("%w: %s", err, stderr)
				}
			})
		}
		wg.Wait()
		for i, err := range errs {
			if err != nil {
				t.Errorf("burk tag %s: %v", words[i], err)
			}
		}
		want := `{
  "assets/kenney.zip": [
    "alpha",
    "charlie",
    "echo",
    "golf",
    "ui"
  ],
  "assets/kenney.zip!/Sprites/door.png": [
    "bravo",
    "delta",
    "foxtrot",
    "hotel"
  ]
}
`
		if got := tagsFile(t, home); got != want {
			t.Errorf("after concurrent burk tag runs tags.json holds\n%s\nwant every word:\n%s", got, want)
		}
	})
}

func TestTagErrors(t *testing.T) {
	// each case tags psx-nature cozy first, then runs burk tag with args on
	// writeLicenceRoot: it must fail, print nothing on stdout, say each of
	// want, and leave tags.json as it was.
	mossCozy := []string{"cozy", licPSX, "burk tag " + licPSX + " cozy --remove"}
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"an_unknown_id_or_pack_says_to_run_burk_search_or_burk_packs",
			[]string{"dragons", "ui"}, []string{`"dragons"`, "burk search", "burk packs"}},
		{"a_pack_name_matching_several_packs_is_an_error_listing_their_keys",
			[]string{"music", "ui"}, []string{"assets/music.zip", "assets/sounds/music.zip"}},
		{"no_word_says_a_word_is_needed",
			[]string{licKenney}, []string{"word"}},
		{"a_word_with_a_dash_is_refused_naming_it",
			[]string{licKenney, "sci-fi"}, []string{`"sci-fi"`}},
		{"a_word_with_an_underscore_is_refused_naming_it",
			[]string{licKenney, "low_poly"}, []string{`"low_poly"`}},
		{"a_word_with_a_space_is_refused_naming_it",
			[]string{licKenney, "cozy town"}, []string{`"cozy town"`}},
		{"an_empty_word_is_refused",
			[]string{licKenney, ""}, []string{`""`}},
		{"a_star_is_refused",
			[]string{licKenney, "ui*"}, []string{`"ui*"`}},
		{"one_bad_word_writes_none_of_the_others",
			[]string{licKenney, "ui", "sci-fi"}, []string{`"sci-fi"`}},
		{"removing_a_word_the_pack_lacks_names_it_and_says_to_run_burk_info",
			[]string{licPSX, "ui", "--remove"}, []string{`"ui"`, licPSX, "burk info"}},
		{"removing_from_an_untagged_pack_names_the_word",
			[]string{licKenney, "ui", "--remove"}, []string{`"ui"`, licKenney}},
		{"removing_several_words_one_missing_removes_none",
			[]string{licPSX, "cozy", "ui", "--remove"}, []string{`"ui"`}},
		{"removing_from_an_asset_a_word_of_its_pack_says_to_remove_it_from_the_pack",
			append([]string{mossID}, "cozy", "--remove"), mossCozy},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			tag(t, root, licPSX, "cozy")
			before := tagsFile(t, home)
			out, err := run(t, append(append([]string{"tag"}, c.args...), "--root", root)...)
			if err == nil {
				t.Fatalf("burk tag %s succeeded, printing %q; want an error", strings.Join(c.args, " "), out)
			}
			if out != "" {
				t.Errorf("burk tag %s printed %q on stdout, want nothing", strings.Join(c.args, " "), out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk tag %s said %q, want it to say %s", strings.Join(c.args, " "), err, w)
				}
			}
			if after := tagsFile(t, home); after != before {
				t.Errorf("a failed burk tag changed tags.json from\n%s\nto\n%s", before, after)
			}
		})
	}
	t.Run("a_broken_tags_json_is_an_error_naming_it_and_is_left_as_it_was", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		broken := `{"assets/kenney.zip": {"tags": ["ui"]}}`
		writeTags(t, home, broken)
		for _, args := range [][]string{{"tag", licKenney, "cozy"}, {"info", licKenney}, {"info", doorID}} {
			out, err := run(t, append(args, "--root", root)...)
			if err == nil {
				t.Fatalf("burk %s with a broken tags.json succeeded, printing %q; want an error", strings.Join(args, " "), out)
			}
			for _, w := range []string{tagsPath(home), "assets/kenney.zip", "fix or delete"} {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk %s with a broken tags.json said %q, want it to say %s", strings.Join(args, " "), err, w)
				}
			}
		}
		if got := tagsFile(t, home); got != broken {
			t.Errorf("burk tag rewrote a broken tags.json as\n%s\nwant it left as the owner wrote it", got)
		}
	})
}
