package cmd

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"burk/testkit"
)

// TestExportHostile covers what review round 1 of m7 found: files that would
// leave the game's assets folder or replace its own files, exports at once,
// and assets the index has no crc32 for.
func TestExportHostile(t *testing.T) {
	for _, entry := range []string{"..", "x/..", "d/."} {
		t.Run("a_zip_entry_named_"+strings.NewReplacer("/", "_", ".", "dot").Replace(entry)+"_is_refused_writing_nothing", func(t *testing.T) {
			home := setupExport(t)
			testkit.WriteZip(t, filepath.Join(home, "assets", "evil.zip"),
				testkit.File{Path: entry, Data: []byte("evil"), Stored: true})
			id := idOf("assets/evil.zip", entry)
			games := filepath.Join(home, "games")
			before := tree(t, games)
			for _, args := range [][]string{{"demo", id, "--to", "sfx"}, {"demo", id, "--to", "sfx", "--dry-run"}} {
				if _, _, err := runBoth(t, append([]string{"export"}, args...)...); err == nil {
					t.Errorf("burk export %s of the entry %q succeeded, want it refused", strings.Join(args, " "), entry)
				}
			}
			if after := tree(t, games); !slices.Equal(after, before) {
				t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
			}
		})
	}
	for _, file := range []string{"../../outside.png", "../door.png", "LICENSE.md", "burk.json", "Burk.MD", "license.md"} {
		t.Run("a_burk_json_entry_at_"+strings.NewReplacer("/", "_", ".", "dot").Replace(file)+"_is_refused_naming_burk_json", func(t *testing.T) {
			home := setupExport(t)
			export(t, "demo", exDoor)
			p := filepath.Join(gameAssets(home), "burk.json")
			m := strings.Replace(readFile(t, p), `"file": "images/door.png"`, `"file": "`+file+`"`, 1)
			testkit.WriteFiles(t, gameAssets(home), testkit.File{Path: "burk.json", Data: []byte(m)})
			before := tree(t, home)
			_, _, err := runBoth(t, "export", "demo")
			if err == nil || !strings.Contains(err.Error(), "burk.json") {
				t.Fatalf("burk export demo with an entry at %q returned %v, want an error naming burk.json", file, err)
			}
			after := slices.DeleteFunc(tree(t, home), func(f string) bool { return strings.HasPrefix(f, ".cache/") })
			before = slices.DeleteFunc(before, func(f string) bool { return strings.HasPrefix(f, ".cache/") })
			if !slices.Equal(after, before) {
				t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
			}
		})
	}
	t.Run("a_symlinked_folder_leading_outside_assets_is_refused", func(t *testing.T) {
		home := setupExport(t)
		outside := filepath.Join(home, "outside")
		if err := os.MkdirAll(outside, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(gameAssets(home), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(outside, filepath.Join(gameAssets(home), "images")); err != nil {
			t.Fatal(err)
		}
		if _, _, err := runBoth(t, "export", "demo", exDoor); err == nil {
			t.Error("burk export through a symlink out of assets succeeded, want it refused")
		}
		if got := tree(t, outside); len(got) != 1 {
			t.Errorf("burk export wrote outside the game: %q", got)
		}
	})
	t.Run("exports_at_once_are_all_recorded", func(t *testing.T) {
		home := setupExport(t)
		var wg sync.WaitGroup
		errs := make([]error, len(exportAll))
		for i, id := range exportAll {
			wg.Go(func() { _, _, errs[i] = runBoth(t, "export", "demo", id) })
		}
		wg.Wait()
		for i, err := range errs {
			if err != nil {
				t.Errorf("burk export demo %s: %v", exportAll[i], err)
			}
		}
		cmdGolden(t, "export_burk.json", readFile(t, filepath.Join(gameAssets(home), "burk.json")))
	})
	t.Run("an_archive_the_index_has_no_crc32_for_is_already_there_the_second_time", func(t *testing.T) {
		home := setupExport(t)
		testkit.WriteFiles(t, filepath.Join(home, "assets", "sounds"), testkit.Placeholder("kit.unitypackage"))
		id := idOf("assets/sounds", "kit.unitypackage")
		export(t, "demo", id, "--to", "raw")
		out := export(t, "demo", id)
		want := planLine("already there", "raw/kit.unitypackage", id, "assets/sounds!/kit.unitypackage")
		if got := lines(out); !slices.Equal(got, []string{want}) {
			t.Errorf("a second burk export of an archive printed\n%s\nwant\n%s", out, want)
		}
	})
}
