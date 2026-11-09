package cmd

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/testkit"
)

// TestExportReserved covers review round 2 of m7: burk.json, burk.md and
// LICENSE.md are refused as folders too, and through a symlink back into
// assets.
func TestExportReserved(t *testing.T) {
	for _, to := range []string{"burk.json", "BURK.md", "LICENSE.md", "license.md/sub"} {
		t.Run("to_"+strings.NewReplacer("/", "_", ".", "dot").Replace(to)+"_is_refused_writing_nothing", func(t *testing.T) {
			home := setupExport(t)
			export(t, "demo", exClick)
			games := filepath.Join(home, "games")
			before := tree(t, games)
			_, _, err := runBoth(t, "export", "demo", exDoor, "--to", to)
			if err == nil || !strings.Contains(err.Error(), "another folder") {
				t.Errorf("burk export --to %s returned %v, want it refused saying to pick another folder", to, err)
			}
			if after := tree(t, games); !slices.Equal(after, before) {
				t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
			}
		})
	}
	t.Run("a_burk_json_entry_inside_a_burk_json_folder_is_refused", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor)
		p := filepath.Join(gameAssets(home), "burk.json")
		m := strings.Replace(readFile(t, p), `"file": "images/door.png"`, `"file": "burk.json/x.png"`, 1)
		testkit.WriteFiles(t, gameAssets(home), testkit.File{Path: "burk.json", Data: []byte(m)})
		before := tree(t, gameAssets(home))
		if _, _, err := runBoth(t, "export", "demo"); err == nil || !strings.Contains(err.Error(), "burk.json/x.png") || !strings.Contains(err.Error(), "take the place") {
			t.Errorf("burk export demo with an entry burk.json/x.png returned %v, want it refused naming it as taking the place of burk.json", err)
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("a_symlink_back_to_assets_cannot_create_licence_md", func(t *testing.T) {
		home := setupExport(t)
		testkit.WriteZip(t, filepath.Join(home, "assets", "lic.zip"),
			testkit.File{Path: "LICENSE.md", Data: []byte("not the owner's"), Stored: true})
		if err := os.MkdirAll(gameAssets(home), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(".", filepath.Join(gameAssets(home), "sub")); err != nil {
			t.Fatal(err)
		}
		if _, _, err := runBoth(t, "export", "demo", idOf("assets/lic.zip", "LICENSE.md"), "--to", "sub"); err == nil {
			t.Error("burk export --to sub, sub -> ., of a LICENSE.md succeeded, want it refused")
		}
		if _, err := os.Lstat(filepath.Join(gameAssets(home), "LICENSE.md")); !errors.Is(err, fs.ErrNotExist) {
			t.Errorf("assets/LICENSE.md exists after the refused export (%v), want none", err)
		}
	})
}
