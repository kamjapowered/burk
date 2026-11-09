package cmd

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/testkit"
)

// writeLicenceRoot builds <home>/assets and returns it. every zip is stored,
// so its size is the same on every run:
//
//	assets/kenney.zip                   License.txt, Docs/readme.md, Docs/notes.txt,
//	                                    Sprites/door.png, Extra/bonus.zip
//	assets/kenney.zip!/Extra/bonus.zip  terms.pdf, click.ogg
//	assets/music.zip                    theme.ogg
//	assets/psx-nature.zip               Textures/moss.png, CREDITS.md
//	assets/sounds                       folder: rain.wav, credits.txt
//	assets/sounds/music.zip             loop.ogg: a second pack named music
func writeLicenceRoot(t *testing.T, home string) string {
	t.Helper()
	root := filepath.Join(home, "assets")
	bonus := testkit.ZipBytes(t,
		testkit.File{Path: "terms.pdf", Data: []byte("%PDF terms"), Stored: true},
		testkit.File{Path: "click.ogg", Data: []byte("ogg click"), Stored: true})
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"),
		testkit.File{Path: "License.txt", Data: []byte("CC0"), Stored: true},
		testkit.File{Path: "Docs/readme.md", Data: []byte("# kenney"), Stored: true},
		testkit.File{Path: "Docs/notes.txt", Data: []byte("notes"), Stored: true},
		testkit.File{Path: "Sprites/door.png", Data: []byte("png"), Stored: true},
		testkit.File{Path: "Extra/bonus.zip", Data: bonus, Stored: true})
	testkit.WriteZip(t, filepath.Join(root, "music.zip"),
		testkit.File{Path: "theme.ogg", Data: []byte("ogg theme"), Stored: true})
	testkit.WriteZip(t, filepath.Join(root, "psx-nature.zip"),
		testkit.File{Path: "Textures/moss.png", Data: []byte("png"), Stored: true},
		testkit.File{Path: "CREDITS.md", Data: []byte("by psx"), Stored: true})
	testkit.WriteFiles(t, filepath.Join(root, "sounds"),
		testkit.File{Path: "rain.wav", Data: []byte("RIFF rain")},
		testkit.File{Path: "credits.txt", Data: []byte("rain by someone")})
	testkit.WriteZip(t, filepath.Join(root, "sounds", "music.zip"),
		testkit.File{Path: "loop.ogg", Data: []byte("ogg loop"), Stored: true})
	return root
}

// the packs of writeLicenceRoot, by key.
const (
	licKenney = "assets/kenney.zip"
	licBonus  = "assets/kenney.zip!/Extra/bonus.zip"
	licPSX    = "assets/psx-nature.zip"
	licSounds = "assets/sounds"
)

// licencesPath is where burk keeps licences.json under the temp home.
func licencesPath(home string) string {
	return filepath.Join(home, ".config", "burk", "licences.json")
}

// licencesFile returns licences.json under the temp home, "" when there is
// none.
func licencesFile(t *testing.T, home string) string {
	t.Helper()
	data, err := os.ReadFile(licencesPath(home))
	if errors.Is(err, fs.ErrNotExist) {
		return ""
	}
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// confirm runs burk licence with args on root and fails t when it fails.
func confirm(t *testing.T, root string, args ...string) string {
	t.Helper()
	out, stderr, err := runBoth(t, append(append([]string{"licence"}, args...), "--root", root)...)
	if err != nil {
		t.Fatalf("burk licence %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	return out
}

// cmdGolden fails t when got differs from testdata/name. the golden files are
// changed only by a tester.
func cmdGolden(t *testing.T, name, got string) {
	t.Helper()
	want, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	if got != string(want) {
		t.Errorf("output differs from testdata/%s\ngot:\n%s\nwant:\n%s", name, got, want)
	}
}

func TestLicence(t *testing.T) {
	t.Run("licence_file_writes_licences_json_keyed_by_pack_key", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		out := confirm(t, root, licKenney, "--file", "License.txt", "--label", "CC0")
		if want := "key  assets/kenney.zip\nlicence  License.txt\nlabel  CC0\n"; out != want {
			t.Errorf("burk licence printed\n%s\nwant\n%s", out, want)
		}
		want := `{
  "assets/kenney.zip": {
    "file": "License.txt",
    "label": "CC0"
  }
}
`
		if got := licencesFile(t, home); got != want {
			t.Errorf("licences.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("licence_none_writes_none_true", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		out := confirm(t, root, licSounds, "--none")
		if want := "key  assets/sounds\nlicence  none\n"; out != want {
			t.Errorf("burk licence --none printed\n%s\nwant\n%s", out, want)
		}
		want := "{\n  \"assets/sounds\": {\n    \"none\": true\n  }\n}\n"
		if got := licencesFile(t, home); got != want {
			t.Errorf("licences.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("licence_none_takes_a_label", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licSounds, "--none", "--label", "itch.io personal + commercial")
		want := "{\n  \"assets/sounds\": {\n    \"none\": true,\n    \"label\": \"itch.io personal + commercial\"\n  }\n}\n"
		if got := licencesFile(t, home); got != want {
			t.Errorf("licences.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("a_pack_name_is_as_good_as_its_key", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, "psx-nature", "--file", "CREDITS.md")
		want := "{\n  \"assets/psx-nature.zip\": {\n    \"file\": \"CREDITS.md\"\n  }\n}\n"
		if got := licencesFile(t, home); got != want {
			t.Errorf("licences.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("any_file_of_the_pack_can_be_confirmed_not_only_a_candidate", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licKenney, "--file", "Docs/notes.txt")
		if got := licencesFile(t, home); !strings.Contains(got, `"file": "Docs/notes.txt"`) {
			t.Errorf("licences.json holds\n%s\nwant Docs/notes.txt confirmed", got)
		}
	})
	t.Run("a_file_in_a_nested_zip_is_confirmed_on_the_nested_pack", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licBonus, "--file", "terms.pdf")
		want := "{\n  \"assets/kenney.zip!/Extra/bonus.zip\": {\n    \"file\": \"terms.pdf\"\n  }\n}\n"
		if got := licencesFile(t, home); got != want {
			t.Errorf("licences.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("confirming_again_replaces_the_pack_entry_and_keeps_the_others", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licKenney, "--file", "License.txt", "--label", "CC0")
		confirm(t, root, licSounds, "--none")
		confirm(t, root, licKenney, "--file", "Docs/readme.md")
		want := `{
  "assets/kenney.zip": {
    "file": "Docs/readme.md"
  },
  "assets/sounds": {
    "none": true
  }
}
`
		if got := licencesFile(t, home); got != want {
			t.Errorf("licences.json holds\n%s\nwant\n%s", got, want)
		}
	})
	t.Run("licences_json_honours_xdg_config_home", func(t *testing.T) {
		home := isolate(t)
		xdg := filepath.Join(home, "xdg")
		t.Setenv("XDG_CONFIG_HOME", xdg)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licKenney, "--file", "License.txt")
		if _, err := os.Stat(filepath.Join(xdg, "burk", "licences.json")); err != nil {
			t.Errorf("no licences.json under $XDG_CONFIG_HOME/burk: %v", err)
		}
		if got := licencesFile(t, home); got != "" {
			t.Errorf("licences.json written under ~/.config too, want only under $XDG_CONFIG_HOME")
		}
	})
	t.Run("licences_json_survives_a_deleted_cache", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licKenney, "--file", "License.txt", "--label", "CC0")
		if err := os.RemoveAll(filepath.Join(home, ".cache", "burk")); err != nil {
			t.Fatal(err)
		}
		out, stderr, err := runBoth(t, "info", licKenney, "--root", root)
		if err != nil {
			t.Fatalf("burk info %s after deleting the cache: %v\n%s", licKenney, err, stderr)
		}
		if !strings.HasSuffix(out, "\nlicence  License.txt\nlabel  CC0\n") {
			t.Errorf("burk info %s after deleting the cache printed\n%s\nwant the confirmed License.txt and CC0 (decisions/0002)", licKenney, out)
		}
	})
	t.Run("licence_refreshes_the_index_first", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licSounds, "--none")
		testkit.WriteFiles(t, filepath.Join(root, "sounds"), testkit.File{Path: "LICENSE.md", Data: []byte("mit")})
		confirm(t, root, licSounds, "--file", "LICENSE.md")
		if got := licencesFile(t, home); !strings.Contains(got, `"file": "LICENSE.md"`) {
			t.Errorf("licences.json holds\n%s\nwant LICENSE.md, a file added since the last command (decisions/0004)", got)
		}
	})
}

func TestLicenceErrors(t *testing.T) {
	// each case confirms psx-nature first, then runs burk licence with args on
	// writeLicenceRoot: it must fail, print nothing on stdout, say each of
	// want, and leave licences.json as it was.
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"a_file_not_in_the_pack_says_to_run_burk_info",
			[]string{licKenney, "--file", "LICENSE.txt"}, []string{"LICENSE.txt", licKenney, "burk info"}},
		{"a_file_of_a_nested_zip_is_not_in_its_parent_pack",
			[]string{licKenney, "--file", "terms.pdf"}, []string{"terms.pdf", licKenney, "burk info"}},
		{"a_folder_is_not_a_file",
			[]string{licKenney, "--file", "Docs"}, []string{"Docs", "burk info"}},
		{"file_and_none_together_is_an_error",
			[]string{licKenney, "--file", "License.txt", "--none"}, []string{"--file", "--none"}},
		{"neither_file_nor_none_says_what_to_run",
			[]string{licKenney, "--label", "CC0"}, []string{"--file", "--none", "burk info"}},
		{"an_unknown_pack_says_to_run_burk_packs",
			[]string{"dragons", "--none"}, []string{"dragons", "burk packs"}},
		{"a_pack_name_matching_several_packs_is_an_error_listing_their_keys",
			[]string{"music", "--none"}, []string{"assets/music.zip", "assets/sounds/music.zip"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			confirm(t, root, licPSX, "--none")
			before := licencesFile(t, home)
			out, err := run(t, append(append([]string{"licence"}, c.args...), "--root", root)...)
			if err == nil {
				t.Fatalf("burk licence %s succeeded, printing %q; want an error", strings.Join(c.args, " "), out)
			}
			if out != "" {
				t.Errorf("burk licence %s printed %q on stdout, want nothing", strings.Join(c.args, " "), out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk licence %s said %q, want it to say %s", strings.Join(c.args, " "), err, w)
				}
			}
			if after := licencesFile(t, home); after != before {
				t.Errorf("a failed burk licence changed licences.json from\n%s\nto\n%s", before, after)
			}
		})
	}
}

func TestInfoLicence(t *testing.T) {
	// each case confirms with confirms (each a burk licence argument list),
	// then runs burk info arg: its output must end with want.
	cases := []struct {
		name     string
		confirms [][]string
		arg      string
		want     string
	}{
		{"info_of_an_unconfirmed_pack_lists_its_candidates_best_first", nil, licKenney,
			"\nassets  4: image 1, other 3\nlicence  not confirmed\ncandidate  License.txt\ncandidate  Docs/readme.md\n"},
		{"info_of_an_unconfirmed_folder_pack_lists_its_candidates", nil, licSounds,
			"\nlicence  not confirmed\ncandidate  credits.txt\n"},
		{"info_of_a_pack_with_no_candidates_says_not_confirmed", nil, "assets/music.zip",
			"\nlicence  not confirmed\n"},
		{"info_of_a_nested_pack_lists_only_its_own_candidates", nil, licBonus,
			"\nlicence  not confirmed\ncandidate  terms.pdf\n"},
		{"info_of_a_confirmed_pack_shows_the_file_and_label_not_the_candidates",
			[][]string{{licKenney, "--file", "Docs/readme.md", "--label", "CC0"}}, licKenney,
			"\nassets  4: image 1, other 3\nlicence  Docs/readme.md\nlabel  CC0\n"},
		{"info_of_a_pack_confirmed_to_have_none_says_none",
			[][]string{{licSounds, "--none"}}, licSounds,
			"\nassets  2: audio 1, other 1\nlicence  none\n"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			for _, args := range c.confirms {
				confirm(t, root, args...)
			}
			out, stderr, err := runBoth(t, "info", c.arg, "--root", root)
			if err != nil {
				t.Fatalf("burk info %s: %v\n%s", c.arg, err, stderr)
			}
			if !strings.HasSuffix(out, c.want) {
				t.Errorf("burk info %s printed\n%s\nwant it to end with%s", c.arg, out, c.want)
			}
		})
	}
	t.Run("info_json_of_a_pack_holds_its_licence_or_its_candidates", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licSounds, "--none", "--label", "itch.io")
		type doc struct {
			Pack struct {
				Licence    *map[string]any `json:"licence"`
				Candidates *[]string       `json:"candidates"`
			} `json:"pack"`
		}
		read := func(arg string) doc {
			out, err := run(t, "info", arg, "--json", "--root", root)
			if err != nil {
				t.Fatalf("burk info %s --json: %v", arg, err)
			}
			var d doc
			if err := json.Unmarshal([]byte(out), &d); err != nil {
				t.Fatalf("burk info %s --json printed %q: %v", arg, out, err)
			}
			return d
		}
		kenney := read(licKenney)
		if kenney.Pack.Licence != nil || kenney.Pack.Candidates == nil ||
			!slices.Equal(*kenney.Pack.Candidates, []string{"License.txt", "Docs/readme.md"}) {
			t.Errorf("burk info %s --json held licence %v, candidates %v; want null and [License.txt Docs/readme.md]",
				licKenney, kenney.Pack.Licence, kenney.Pack.Candidates)
		}
		sounds := read(licSounds)
		if sounds.Pack.Licence == nil || (*sounds.Pack.Licence)["none"] != true ||
			(*sounds.Pack.Licence)["label"] != "itch.io" || sounds.Pack.Candidates != nil {
			t.Errorf("burk info %s --json held licence %v, candidates %v; want {none: true, label: itch.io} and no candidates",
				licSounds, sounds.Pack.Licence, sounds.Pack.Candidates)
		}
	})
	t.Run("a_broken_licences_json_is_an_error_naming_it", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		if err := os.MkdirAll(filepath.Dir(licencesPath(home)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(licencesPath(home), []byte(`{"assets/kenney.zip": `), 0o644); err != nil {
			t.Fatal(err)
		}
		out, err := run(t, "info", licKenney, "--root", root)
		if err == nil {
			t.Fatalf("burk info with a broken licences.json succeeded, printing %q; want an error", out)
		}
		if !strings.Contains(err.Error(), licencesPath(home)) {
			t.Errorf("burk info with a broken licences.json said %q, want it to name %s", err, licencesPath(home))
		}
	})
}

func TestPacksUnlicensed(t *testing.T) {
	t.Run("unlicensed_lists_the_packs_with_no_confirmation", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licKenney, "--file", "License.txt")
		confirm(t, root, licSounds, "--none")
		out, err := run(t, "packs", "--unlicensed", "--root", root)
		if err != nil {
			t.Fatalf("burk packs --unlicensed: %v", err)
		}
		cmdGolden(t, "packs_unlicensed.txt", out)
	})
	t.Run("unlicensed_json_lists_the_same_packs", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		confirm(t, root, licKenney, "--file", "License.txt")
		confirm(t, root, licSounds, "--none")
		want := []string{licBonus, "assets/music.zip", licPSX, "assets/sounds/music.zip"}
		if got := keysOf(packsJSON(t, "--unlicensed", "--root", root)); !slices.Equal(got, want) {
			t.Errorf("burk packs --unlicensed --json held %q, want %q", got, want)
		}
	})
	t.Run("with_no_licences_json_every_pack_is_unlicensed", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		all, err := run(t, "packs", "--root", root)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		out, err := run(t, "packs", "--unlicensed", "--root", root)
		if err != nil {
			t.Fatalf("burk packs --unlicensed: %v", err)
		}
		if out != all || len(lines(all)) != 6 {
			t.Errorf("burk packs --unlicensed with no licences.json printed\n%s\nwant every pack, as burk packs:\n%s", out, all)
		}
	})
	t.Run("a_confirmation_of_a_pack_no_longer_there_changes_nothing", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		all, err := run(t, "packs", "--root", root)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		if err := os.MkdirAll(filepath.Dir(licencesPath(home)), 0o755); err != nil {
			t.Fatal(err)
		}
		gone := `{"assets/gone.zip": {"file": "License.txt"}}`
		if err := os.WriteFile(licencesPath(home), []byte(gone), 0o644); err != nil {
			t.Fatal(err)
		}
		out, err := run(t, "packs", "--unlicensed", "--root", root)
		if err != nil {
			t.Fatalf("burk packs --unlicensed: %v", err)
		}
		if out != all {
			t.Errorf("burk packs --unlicensed printed\n%s\nwant every pack:\n%s", out, all)
		}
	})
}
