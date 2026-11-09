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
	"time"

	"burk/testkit"
)

// writeExportRoot builds <home>/assets and returns it. every zip is stored
// and every file's bytes are fixed, so crc32s and sizes are the same on
// every run:
//
//	assets/kenney.zip                   License.txt, Sprites/door.png, Fonts/blocky.ttf,
//	                                    Models/pine.glb, Extra/bonus.zip
//	assets/kenney.zip!/Extra/bonus.zip  click.ogg
//	assets/other.zip                    Sprites/door.png: another door.png
//	assets/sounds                       folder: rain.wav, credits.txt
func writeExportRoot(t *testing.T, home string) string {
	t.Helper()
	root := filepath.Join(home, "assets")
	bonus := testkit.ZipBytes(t, testkit.File{Path: "click.ogg", Data: []byte("ogg click"), Stored: true})
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"),
		testkit.File{Path: "License.txt", Data: []byte("CC0 kenney"), Stored: true},
		testkit.File{Path: "Sprites/door.png", Data: []byte("png kenney door"), Stored: true},
		testkit.File{Path: "Fonts/blocky.ttf", Data: []byte("ttf blocky"), Stored: true},
		testkit.File{Path: "Models/pine.glb", Data: []byte("glTF pine"), Stored: true},
		testkit.File{Path: "Extra/bonus.zip", Data: bonus, Stored: true})
	testkit.WriteZip(t, filepath.Join(root, "other.zip"),
		testkit.File{Path: "Sprites/door.png", Data: []byte("png other door"), Stored: true})
	testkit.WriteFiles(t, filepath.Join(root, "sounds"),
		testkit.File{Path: "rain.wav", Data: []byte("RIFF rain")},
		testkit.File{Path: "credits.txt", Data: []byte("rain by someone")})
	return root
}

// the assets of writeExportRoot: their ids, and the bytes each holds.
var (
	exDoor      = idOf("assets/kenney.zip", "Sprites/door.png")
	exClick     = idOf("assets/kenney.zip!/Extra/bonus.zip", "click.ogg")
	exRain      = idOf("assets/sounds", "rain.wav")
	exFont      = idOf("assets/kenney.zip", "Fonts/blocky.ttf")
	exPine      = idOf("assets/kenney.zip", "Models/pine.glb")
	exOtherDoor = idOf("assets/other.zip", "Sprites/door.png")
)

// exportAll are the ids of writeExportRoot's assets that export_burk.json
// lists, and the files each lands at, with their bytes.
var exportAll = []string{exDoor, exClick, exRain, exFont, exPine}

var exportedFiles = map[string]string{
	"images/door.png":  "png kenney door",
	"audio/click.ogg":  "ogg click",
	"audio/rain.wav":   "RIFF rain",
	"fonts/blocky.ttf": "ttf blocky",
	"models/pine.glb":  "glTF pine",
}

// setupExport isolates the test, builds writeExportRoot, writes a config
// whose roots and games folder are under the temp home, makes the game
// folder games/demo (with no assets folder), and confirms two licences:
// kenney's file, and that sounds has none. it returns the temp home.
func setupExport(t *testing.T) string {
	t.Helper()
	home := isolate(t)
	writeExportRoot(t, home)
	writeConfig(t, home, `{"roots": ["~/assets"], "games": "~/games"}`)
	if err := os.MkdirAll(filepath.Join(home, "games", "demo"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{
		{"licence", "assets/kenney.zip", "--file", "License.txt", "--label", "CC0"},
		{"licence", "assets/sounds", "--none", "--label", "CC-BY 4.0"},
	} {
		if _, stderr, err := runBoth(t, args...); err != nil {
			t.Fatalf("burk %s: %v\n%s", strings.Join(args, " "), err, stderr)
		}
	}
	return home
}

// gameAssets is games/demo/assets under the temp home.
func gameAssets(home string) string {
	return filepath.Join(home, "games", "demo", "assets")
}

// export runs burk export with args and fails t when it fails. it returns
// stdout.
func export(t *testing.T, args ...string) string {
	t.Helper()
	out, stderr, err := runBoth(t, append([]string{"export"}, args...)...)
	if err != nil {
		t.Fatalf("burk export %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	return out
}

// readFile returns the file at path, "" when there is none.
func readFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return ""
	}
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

// tree returns every file under dir, as slash-separated paths relative to
// it, with its bytes and mtime: what a command that writes nothing leaves
// as it was.
func tree(t *testing.T, dir string) []string {
	t.Helper()
	var files []string
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(dir, p)
		info, err := d.Info()
		if err != nil {
			return err
		}
		if d.IsDir() {
			files = append(files, filepath.ToSlash(rel)+"/")
			return nil
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		files = append(files, filepath.ToSlash(rel)+" "+info.ModTime().String()+" "+string(data))
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}

// assetFiles is tree without burk.json and burk.md: the exported files.
func assetFiles(t *testing.T, dir string) []string {
	t.Helper()
	return slices.DeleteFunc(tree(t, dir), func(f string) bool {
		return strings.HasPrefix(f, "burk.json ") || strings.HasPrefix(f, "burk.md ")
	})
}

// age sets the mtime of every file under dir an hour back, so a file
// written again shows a new one.
func age(t *testing.T, dir string) {
	t.Helper()
	old := time.Now().Add(-time.Hour).Truncate(time.Second)
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		return os.Chtimes(p, old, old)
	})
	if err != nil {
		t.Fatal(err)
	}
}

// planLine is one line of burk export's plain output.
func planLine(outcome, file, id, locator string) string {
	return outcome + "  " + file + "  " + id + "  " + locator
}

// exportJSON is burk export --json's document.
type exportJSON struct {
	Game   string `json:"game"`
	DryRun bool   `json:"dry_run"`
	Steps  []struct {
		Outcome string `json:"outcome"`
		File    string `json:"file"`
		ID      string `json:"id"`
		Pack    string `json:"pack"`
		Path    string `json:"path"`
		Owner   string `json:"owner"`
	} `json:"steps"`
}

func TestExport(t *testing.T) {
	t.Run("export_copies_assets_from_a_zip_a_nested_zip_and_a_folder_into_their_kind_s_folder", func(t *testing.T) {
		home := setupExport(t)
		export(t, append([]string{"demo"}, exportAll...)...)
		for file, want := range exportedFiles {
			if got := readFile(t, filepath.Join(gameAssets(home), filepath.FromSlash(file))); got != want {
				t.Errorf("games/demo/assets/%s holds %q, want %q", file, got, want)
			}
		}
	})
	t.Run("export_prints_one_new_line_per_asset_in_the_order_given", func(t *testing.T) {
		setupExport(t)
		out := export(t, "demo", exDoor, exClick, exRain)
		want := []string{
			planLine("new", "images/door.png", exDoor, "assets/kenney.zip!/Sprites/door.png"),
			planLine("new", "audio/click.ogg", exClick, "assets/kenney.zip!/Extra/bonus.zip!/click.ogg"),
			planLine("new", "audio/rain.wav", exRain, "assets/sounds!/rain.wav"),
		}
		if got := lines(out); !slices.Equal(got, want) {
			t.Errorf("burk export printed\n%s\nwant\n%s", out, strings.Join(want, "\n"))
		}
	})
	t.Run("export_writes_burk_json_with_pack_path_crc32_size_and_the_pack_s_licence", func(t *testing.T) {
		home := setupExport(t)
		export(t, append([]string{"demo"}, exportAll...)...)
		cmdGolden(t, "export_burk.json", readFile(t, filepath.Join(gameAssets(home), "burk.json")))
	})
	t.Run("burk_json_holds_locators_never_ids", func(t *testing.T) {
		home := setupExport(t)
		export(t, append([]string{"demo"}, exportAll...)...)
		manifest := readFile(t, filepath.Join(gameAssets(home), "burk.json"))
		for _, id := range exportAll {
			if strings.Contains(manifest, id) {
				t.Errorf("burk.json holds the id %s, want only pack keys and paths (decisions/0003)\n%s", id, manifest)
			}
		}
	})
	t.Run("export_writes_burk_md_as_a_per_file_table", func(t *testing.T) {
		home := setupExport(t)
		export(t, append([]string{"demo"}, exportAll...)...)
		cmdGolden(t, "export_burk.md", readFile(t, filepath.Join(gameAssets(home), "burk.md")))
	})
	t.Run("export_to_puts_assets_in_that_folder_inside_assets", func(t *testing.T) {
		home := setupExport(t)
		out := export(t, "demo", exClick, "--to", "sfx/ui")
		if got := readFile(t, filepath.Join(gameAssets(home), "sfx", "ui", "click.ogg")); got != "ogg click" {
			t.Errorf("games/demo/assets/sfx/ui/click.ogg holds %q, want %q", got, "ogg click")
		}
		if _, err := os.Stat(filepath.Join(gameAssets(home), "audio")); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("burk export --to sfx/ui made assets/audio (%v), want nothing outside sfx/ui", err)
		}
		want := planLine("new", "sfx/ui/click.ogg", exClick, "assets/kenney.zip!/Extra/bonus.zip!/click.ogg")
		if got := lines(out); !slices.Equal(got, []string{want}) {
			t.Errorf("burk export --to sfx/ui printed\n%s\nwant\n%s", out, want)
		}
		if m := readFile(t, filepath.Join(gameAssets(home), "burk.json")); !strings.Contains(m, `"file": "sfx/ui/click.ogg"`) {
			t.Errorf("burk.json does not list sfx/ui/click.ogg:\n%s", m)
		}
	})
	t.Run("export_json_prints_the_game_and_its_steps", func(t *testing.T) {
		setupExport(t)
		out := export(t, "demo", exDoor, "--json")
		var doc exportJSON
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("burk export --json printed %q: %v", out, err)
		}
		if doc.Game != "demo" || doc.DryRun || len(doc.Steps) != 1 {
			t.Fatalf("burk export --json printed %+v, want game demo, no dry run, one step", doc)
		}
		s := doc.Steps[0]
		if s.Outcome != "new" || s.File != "images/door.png" || s.ID != exDoor || s.Pack != "assets/kenney.zip" || s.Path != "Sprites/door.png" {
			t.Errorf("burk export --json's step is %+v, want new images/door.png %s assets/kenney.zip Sprites/door.png", s, exDoor)
		}
	})
	t.Run("export_never_modifies_the_packs", func(t *testing.T) {
		home := setupExport(t)
		root := filepath.Join(home, "assets")
		before := tree(t, root)
		export(t, append([]string{"demo"}, exportAll...)...)
		export(t, "demo")
		if after := tree(t, root); !slices.Equal(after, before) {
			t.Errorf("the packs changed under burk export:\nbefore %q\nafter  %q", before, after)
		}
	})
}

func TestExportLicenceMD(t *testing.T) {
	const handWritten = "# license\n\n| file | author |\n| --- | --- |\n| audios/click-1.wav | kamja powered |\n"
	cases := []struct {
		name     string
		exported bool     // the assets were exported before LICENSE.md was written
		args     []string // the burk export run after
	}{
		{"export_never_touches_a_hand_written_licence_md",
			false, append([]string{"demo"}, exportAll...)},
		{"export_alone_never_touches_a_hand_written_licence_md",
			true, []string{"demo"}},
		{"export_dry_run_never_touches_a_hand_written_licence_md",
			false, []string{"demo", exDoor, "--dry-run"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := setupExport(t)
			if c.exported {
				export(t, append([]string{"demo"}, exportAll...)...)
			}
			lic := filepath.Join(gameAssets(home), "LICENSE.md")
			testkit.WriteFiles(t, gameAssets(home), testkit.File{Path: "LICENSE.md", Data: []byte(handWritten)})
			age(t, gameAssets(home))
			before, err := os.Stat(lic)
			if err != nil {
				t.Fatal(err)
			}
			export(t, c.args...)
			after, err := os.Stat(lic)
			if err != nil {
				t.Fatalf("LICENSE.md is gone after burk export: %v", err)
			}
			if got := readFile(t, lic); got != handWritten || !after.ModTime().Equal(before.ModTime()) {
				t.Errorf("burk export touched LICENSE.md: it holds %q (mtime %v), want %q (mtime %v)",
					got, after.ModTime(), handWritten, before.ModTime())
			}
		})
	}
}

func TestExportAlreadyThere(t *testing.T) {
	t.Run("an_already_there_asset_is_not_copied_twice", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor, exClick)
		age(t, gameAssets(home))
		before := assetFiles(t, gameAssets(home))
		out := export(t, "demo", exDoor, exClick)
		want := []string{
			planLine("already there", "images/door.png", exDoor, "assets/kenney.zip!/Sprites/door.png"),
			planLine("already there", "audio/click.ogg", exClick, "assets/kenney.zip!/Extra/bonus.zip!/click.ogg"),
		}
		if got := lines(out); !slices.Equal(got, want) {
			t.Errorf("a second burk export printed\n%s\nwant\n%s", out, strings.Join(want, "\n"))
		}
		if after := assetFiles(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("a second burk export copied the assets again:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("an_asset_exported_with_to_is_already_there_at_its_manifest_file", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exClick, "--to", "sfx")
		out := export(t, "demo", exClick)
		want := planLine("already there", "sfx/click.ogg", exClick, "assets/kenney.zip!/Extra/bonus.zip!/click.ogg")
		if got := lines(out); !slices.Equal(got, []string{want}) {
			t.Errorf("burk export of an asset exported with --to printed\n%s\nwant\n%s", out, want)
		}
		if _, err := os.Stat(filepath.Join(gameAssets(home), "audio", "click.ogg")); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("burk export copied click.ogg a second time into audio/ (%v), want it only in sfx/", err)
		}
	})
	t.Run("an_identical_file_burk_did_not_export_is_already_there_and_recorded", func(t *testing.T) {
		home := setupExport(t)
		testkit.WriteFiles(t, gameAssets(home), testkit.File{Path: "images/door.png", Data: []byte("png kenney door")})
		out := export(t, "demo", exDoor)
		want := planLine("already there", "images/door.png", exDoor, "assets/kenney.zip!/Sprites/door.png")
		if got := lines(out); !slices.Equal(got, []string{want}) {
			t.Errorf("burk export over an identical file printed\n%s\nwant\n%s", out, want)
		}
		if m := readFile(t, filepath.Join(gameAssets(home), "burk.json")); !strings.Contains(m, `"file": "images/door.png"`) {
			t.Errorf("burk.json does not list images/door.png:\n%s", m)
		}
	})
}

func TestExportConflict(t *testing.T) {
	t.Run("a_different_file_at_the_target_is_refused_naming_the_asset_that_owns_it", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor)
		before := tree(t, gameAssets(home))
		_, stderr, err := runBoth(t, "export", "demo", exOtherDoor)
		if err == nil {
			t.Fatalf("burk export of a second door.png succeeded, want it refused\n%s", stderr)
		}
		for _, want := range []string{"images/door.png", "assets/kenney.zip!/Sprites/door.png", "--to"} {
			if !strings.Contains(err.Error(), want) {
				t.Errorf("burk export's error %q does not say %q", err, want)
			}
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("to_resolves_a_conflict", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor)
		export(t, "demo", exOtherDoor, "--to", "alt")
		if got := readFile(t, filepath.Join(gameAssets(home), "alt", "door.png")); got != "png other door" {
			t.Errorf("games/demo/assets/alt/door.png holds %q, want %q", got, "png other door")
		}
		if got := readFile(t, filepath.Join(gameAssets(home), "images", "door.png")); got != "png kenney door" {
			t.Errorf("games/demo/assets/images/door.png holds %q, want %q", got, "png kenney door")
		}
		m := readFile(t, filepath.Join(gameAssets(home), "burk.json"))
		for _, want := range []string{`"file": "alt/door.png"`, `"file": "images/door.png"`} {
			if !strings.Contains(m, want) {
				t.Errorf("burk.json does not hold %s:\n%s", want, m)
			}
		}
	})
	t.Run("a_file_burk_did_not_export_at_the_target_is_refused", func(t *testing.T) {
		home := setupExport(t)
		testkit.WriteFiles(t, gameAssets(home), testkit.File{Path: "images/door.png", Data: []byte("my own door")})
		before := tree(t, gameAssets(home))
		_, stderr, err := runBoth(t, "export", "demo", exDoor)
		if err == nil {
			t.Fatalf("burk export over a file it did not export succeeded, want it refused\n%s", stderr)
		}
		for _, want := range []string{"images/door.png", "--to"} {
			if !strings.Contains(err.Error(), want) {
				t.Errorf("burk export's error %q does not say %q", err, want)
			}
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("a_conflict_refuses_the_whole_export", func(t *testing.T) {
		home := setupExport(t)
		testkit.WriteFiles(t, gameAssets(home), testkit.File{Path: "images/door.png", Data: []byte("my own door")})
		before := tree(t, gameAssets(home))
		_, _, err := runBoth(t, "export", "demo", exClick, exDoor)
		if err == nil || !strings.Contains(err.Error(), "images/door.png") {
			t.Fatalf("burk export with one conflict returned %v, want it refused naming images/door.png", err)
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("a refused burk export wrote the assets without a conflict:\nbefore %q\nafter  %q", before, after)
		}
	})
}

func TestExportDryRun(t *testing.T) {
	t.Run("dry_run_prints_the_plan_and_writes_nothing", func(t *testing.T) {
		home := setupExport(t)
		games := filepath.Join(home, "games")
		before := tree(t, games)
		out := export(t, "demo", exDoor, exRain, "--dry-run")
		want := []string{
			planLine("new", "images/door.png", exDoor, "assets/kenney.zip!/Sprites/door.png"),
			planLine("new", "audio/rain.wav", exRain, "assets/sounds!/rain.wav"),
		}
		if got := lines(out); !slices.Equal(got, want) {
			t.Errorf("burk export --dry-run printed\n%s\nwant\n%s", out, strings.Join(want, "\n"))
		}
		if after := tree(t, games); !slices.Equal(after, before) {
			t.Errorf("burk export --dry-run wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("dry_run_json_says_dry_run_and_writes_nothing", func(t *testing.T) {
		home := setupExport(t)
		games := filepath.Join(home, "games")
		before := tree(t, games)
		out := export(t, "demo", exDoor, "--dry-run", "--json")
		var doc exportJSON
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("burk export --dry-run --json printed %q: %v", out, err)
		}
		if doc.Game != "demo" || !doc.DryRun || len(doc.Steps) != 1 || doc.Steps[0].Outcome != "new" {
			t.Errorf("burk export --dry-run --json printed %+v, want game demo, dry run, one new step", doc)
		}
		if after := tree(t, games); !slices.Equal(after, before) {
			t.Errorf("burk export --dry-run --json wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("dry_run_shows_a_conflict_and_writes_nothing", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor)
		before := tree(t, gameAssets(home))
		out, _, _ := runBoth(t, "export", "demo", exOtherDoor, "--dry-run")
		want := planLine("conflict", "images/door.png", exOtherDoor, "assets/other.zip!/Sprites/door.png") +
			"  owned by assets/kenney.zip!/Sprites/door.png"
		if got := lines(out); !slices.Equal(got, []string{want}) {
			t.Errorf("burk export --dry-run of a conflict printed\n%s\nwant\n%s", out, want)
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("burk export --dry-run wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("dry_run_of_a_restore_writes_nothing", func(t *testing.T) {
		home := setupExport(t)
		export(t, append([]string{"demo"}, exportAll...)...)
		if err := os.Remove(filepath.Join(gameAssets(home), "audio", "rain.wav")); err != nil {
			t.Fatal(err)
		}
		before := tree(t, gameAssets(home))
		out := export(t, "demo", "--dry-run")
		want := planLine("new", "audio/rain.wav", exRain, "assets/sounds!/rain.wav")
		if !slices.Contains(lines(out), want) {
			t.Errorf("burk export demo --dry-run printed\n%s\nwant a line %q", out, want)
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("burk export demo --dry-run wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
}

func TestExportRestore(t *testing.T) {
	t.Run("export_alone_restores_whatever_is_missing_or_changed", func(t *testing.T) {
		home := setupExport(t)
		export(t, append([]string{"demo"}, exportAll...)...)
		assets := gameAssets(home)
		if err := os.Remove(filepath.Join(assets, "audio", "rain.wav")); err != nil {
			t.Fatal(err)
		}
		testkit.WriteFiles(t, assets, testkit.File{Path: "images/door.png", Data: []byte("scribbled over")})
		out := export(t, "demo")
		want := []string{
			planLine("already there", "audio/click.ogg", exClick, "assets/kenney.zip!/Extra/bonus.zip!/click.ogg"),
			planLine("new", "audio/rain.wav", exRain, "assets/sounds!/rain.wav"),
			planLine("already there", "fonts/blocky.ttf", exFont, "assets/kenney.zip!/Fonts/blocky.ttf"),
			planLine("new", "images/door.png", exDoor, "assets/kenney.zip!/Sprites/door.png"),
			planLine("already there", "models/pine.glb", exPine, "assets/kenney.zip!/Models/pine.glb"),
		}
		got := lines(out)
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Errorf("burk export demo printed\n%s\nwant, in any order\n%s", out, strings.Join(want, "\n"))
		}
		for file, want := range exportedFiles {
			if got := readFile(t, filepath.Join(assets, filepath.FromSlash(file))); got != want {
				t.Errorf("after burk export demo, %s holds %q, want %q", file, got, want)
			}
		}
		cmdGolden(t, "export_burk.json", readFile(t, filepath.Join(assets, "burk.json")))
	})
	t.Run("export_alone_restores_a_file_exported_with_to_where_it_was", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exClick, "--to", "sfx")
		p := filepath.Join(gameAssets(home), "sfx", "click.ogg")
		if err := os.Remove(p); err != nil {
			t.Fatal(err)
		}
		export(t, "demo")
		if got := readFile(t, p); got != "ogg click" {
			t.Errorf("after burk export demo, sfx/click.ogg holds %q, want %q", got, "ogg click")
		}
	})
	t.Run("export_alone_regenerates_burk_md_from_burk_json", func(t *testing.T) {
		home := setupExport(t)
		export(t, append([]string{"demo"}, exportAll...)...)
		assets := gameAssets(home)
		// drop models/pine.glb from burk.json by hand, and scribble on burk.md.
		var doc struct {
			Files []json.RawMessage `json:"files"`
		}
		if err := json.Unmarshal([]byte(readFile(t, filepath.Join(assets, "burk.json"))), &doc); err != nil {
			t.Fatal(err)
		}
		doc.Files = slices.DeleteFunc(doc.Files, func(f json.RawMessage) bool {
			return strings.Contains(string(f), `"file": "models/pine.glb"`)
		})
		data, err := json.MarshalIndent(doc, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		testkit.WriteFiles(t, assets,
			testkit.File{Path: "burk.json", Data: data},
			testkit.File{Path: "burk.md", Data: []byte("stale")})
		export(t, "demo")
		golden, err := os.ReadFile(filepath.Join("testdata", "export_burk.md"))
		if err != nil {
			t.Fatal(err)
		}
		var want []string
		for _, l := range lines(string(golden)) {
			if !strings.Contains(l, "models/pine.glb") {
				want = append(want, l)
			}
		}
		if got := lines(readFile(t, filepath.Join(assets, "burk.md"))); !slices.Equal(got, want) {
			t.Errorf("burk.md after burk export demo is\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
		}
	})
}

func TestExportErrors(t *testing.T) {
	cases := []struct {
		name string
		args []string
		says string // what the error must mention
	}{
		{"a_game_folder_that_does_not_exist_is_refused", []string{"nope", exDoor}, "nope"},
		{"an_unknown_id_is_refused", []string{"demo", "zzzzzzzzzz"}, "zzzzzzzzzz"},
		{"a_to_outside_assets_is_refused", []string{"demo", exDoor, "--to", "../outside"}, "../outside"},
		{"a_game_that_is_not_one_folder_name_is_refused", []string{"..", exDoor}, ".."},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := setupExport(t)
			games := filepath.Join(home, "games")
			root := filepath.Join(home, "assets")
			beforeGames, beforeRoot := tree(t, games), tree(t, root)
			_, stderr, err := runBoth(t, append([]string{"export"}, c.args...)...)
			if err == nil {
				t.Fatalf("burk export %s succeeded, want it refused\n%s", strings.Join(c.args, " "), stderr)
			}
			if !strings.Contains(err.Error(), c.says) {
				t.Errorf("burk export's error %q does not mention %q", err, c.says)
			}
			if after := tree(t, games); !slices.Equal(after, beforeGames) {
				t.Errorf("a refused burk export wrote into games:\nbefore %q\nafter  %q", beforeGames, after)
			}
			if after := tree(t, root); !slices.Equal(after, beforeRoot) {
				t.Errorf("a refused burk export wrote into the root:\nbefore %q\nafter  %q", beforeRoot, after)
			}
		})
	}
}
