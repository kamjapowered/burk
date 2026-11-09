package cmd

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// TestExportDecided covers what m7's tests left open, as the orchestrator
// decided in the roadmap entry.
func TestExportDecided(t *testing.T) {
	exCredits := idOf("assets/sounds", "credits.txt")

	t.Run("an_asset_of_kind_other_with_no_to_is_refused_asking_for_to", func(t *testing.T) {
		home := setupExport(t)
		before := tree(t, filepath.Join(home, "games"))
		_, _, err := runBoth(t, "export", "demo", exCredits)
		if err == nil || !strings.Contains(err.Error(), "--to") || !strings.Contains(err.Error(), "credits.txt") {
			t.Fatalf("burk export of a .txt with no --to returned %v, want it refused naming it and asking for --to", err)
		}
		if after := tree(t, filepath.Join(home, "games")); !slices.Equal(after, before) {
			t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("an_asset_of_kind_other_with_to_is_exported", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exCredits, "--to", "docs")
		if got := readFile(t, filepath.Join(gameAssets(home), "docs", "credits.txt")); got != "rain by someone" {
			t.Errorf("docs/credits.txt holds %q, want %q", got, "rain by someone")
		}
	})
	t.Run("every_export_refreshes_the_manifest_s_licences", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor)
		if _, stderr, err := runBoth(t, "licence", "assets/kenney.zip", "--none", "--label", "MIT"); err != nil {
			t.Fatalf("burk licence: %v\n%s", err, stderr)
		}
		export(t, "demo")
		m := readFile(t, filepath.Join(gameAssets(home), "burk.json"))
		if !strings.Contains(m, `"label": "MIT"`) || strings.Contains(m, "CC0") {
			t.Errorf("burk.json after a licence change and burk export demo:\n%s\nwant the label MIT, not CC0", m)
		}
		if md := readFile(t, filepath.Join(gameAssets(home), "burk.md")); !strings.Contains(md, "MIT") {
			t.Errorf("burk.md after a licence change and burk export demo:\n%s\nwant MIT", md)
		}
	})
	t.Run("a_restore_whose_asset_is_gone_restores_the_rest_and_fails_naming_it", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor, exRain)
		if err := os.Remove(filepath.Join(home, "assets", "sounds", "rain.wav")); err != nil {
			t.Fatal(err)
		}
		if err := os.Remove(filepath.Join(gameAssets(home), "images", "door.png")); err != nil {
			t.Fatal(err)
		}
		_, _, err := runBoth(t, "export", "demo")
		if err == nil || !strings.Contains(err.Error(), "assets/sounds!/rain.wav") {
			t.Fatalf("burk export demo with rain.wav gone returned %v, want an error naming assets/sounds!/rain.wav", err)
		}
		if got := readFile(t, filepath.Join(gameAssets(home), "images", "door.png")); got != "png kenney door" {
			t.Errorf("images/door.png holds %q after the restore, want %q", got, "png kenney door")
		}
		if m := readFile(t, filepath.Join(gameAssets(home), "burk.json")); !strings.Contains(m, `"file": "audio/rain.wav"`) {
			t.Errorf("burk.json lost the gone asset's entry:\n%s", m)
		}
	})
	t.Run("export_alone_with_no_burk_json_prints_nothing_and_writes_nothing", func(t *testing.T) {
		home := setupExport(t)
		before := tree(t, filepath.Join(home, "games"))
		if out := export(t, "demo"); out != "" {
			t.Errorf("burk export demo with no burk.json printed %q, want nothing", out)
		}
		if after := tree(t, filepath.Join(home, "games")); !slices.Equal(after, before) {
			t.Errorf("burk export demo with no burk.json wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
	t.Run("export_has_no_root_flag", func(t *testing.T) {
		home := setupExport(t)
		if _, _, err := runBoth(t, "export", "demo", exDoor, "--root", filepath.Join(home, "assets")); err == nil {
			t.Error("burk export --root succeeded, want an unknown flag: export reads the configured roots")
		}
	})
	t.Run("a_to_of_the_assets_folder_itself_is_refused", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor)
		before := tree(t, gameAssets(home))
		// every file goes in a folder, so none lands on burk.json or LICENSE.md.
		if _, _, err := runBoth(t, "export", "demo", exDoor, "--to", "."); err == nil {
			t.Error("burk export --to . succeeded, want it refused: . is the assets folder itself")
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("a refused burk export wrote:\nbefore %q\nafter  %q", before, after)
		}
	})
}
