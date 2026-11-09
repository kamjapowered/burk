package cmd

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// mkdir makes dir and its parents, and returns it.
func mkdir(t *testing.T, dir string) string {
	t.Helper()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	return dir
}

// wantDoorIn fails t unless game's assets hold exDoor's bytes at
// images/door.png and a burk.json.
func wantDoorIn(t *testing.T, game string) {
	t.Helper()
	assets := filepath.Join(game, "assets")
	if got := readFile(t, filepath.Join(assets, "images", "door.png")); got != "png kenney door" {
		t.Errorf("%s/images/door.png holds %q, want %q", assets, got, "png kenney door")
	}
	if readFile(t, filepath.Join(assets, "burk.json")) == "" {
		t.Errorf("%s has no burk.json", assets)
	}
}

func TestExportGamePath(t *testing.T) {
	// each case makes its game folder under the temp home, moves into a
	// working folder, and names the game by the path relative to it.
	cases := []struct {
		name string
		work string // the working folder, relative to home
		game string // the game folder, relative to home
		arg  string // the <game> argument
	}{
		{"a_path_starting_with_dot_slash_is_the_game_folder", "work", "work/game", "./game"},
		{"a_path_starting_with_dot_dot_slash_is_the_game_folder", "work/sub", "work/game", "../game"},
		{"a_path_inside_a_folder_is_the_game_folder", "work", "work/games2/game", "games2/game"},
		{"a_tilde_path_is_expanded_to_the_home_folder", "work", "x/game", "~/x/game"},
		{"dot_run_from_inside_a_game_folder_is_that_game_folder", "work/game", "work/game", "."},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := setupExport(t)
			game := mkdir(t, filepath.Join(home, c.game))
			t.Chdir(mkdir(t, filepath.Join(home, c.work)))
			beforeGames := tree(t, filepath.Join(home, "games"))
			export(t, c.arg, exDoor)
			wantDoorIn(t, game)
			if after := tree(t, filepath.Join(home, "games")); !slices.Equal(after, beforeGames) {
				t.Errorf("burk export %s wrote into the games folder:\nbefore %q\nafter  %q", c.arg, beforeGames, after)
			}
		})
	}

	t.Run("an_absolute_path_is_the_game_folder", func(t *testing.T) {
		home := setupExport(t)
		game := mkdir(t, filepath.Join(home, "abs", "game"))
		t.Chdir(mkdir(t, filepath.Join(home, "work")))
		export(t, game, exDoor)
		wantDoorIn(t, game)
	})

	t.Run("a_path_works_with_no_games_folder_in_config_json", func(t *testing.T) {
		home := setupExport(t)
		writeConfig(t, home, `{"roots": ["~/assets"]}`)
		game := mkdir(t, filepath.Join(home, "work", "game"))
		t.Chdir(filepath.Join(home, "work"))
		export(t, "./game", exDoor)
		wantDoorIn(t, game)
	})

	t.Run("export_alone_with_a_path_restores_the_manifest", func(t *testing.T) {
		home := setupExport(t)
		game := mkdir(t, filepath.Join(home, "work", "game"))
		t.Chdir(filepath.Join(home, "work"))
		export(t, "./game", exDoor, exRain)
		door := filepath.Join(game, "assets", "images", "door.png")
		if err := os.Remove(door); err != nil {
			t.Fatal(err)
		}
		export(t, "./game")
		wantDoorIn(t, game)
	})

	t.Run("export_alone_with_dot_restores_the_manifest", func(t *testing.T) {
		home := setupExport(t)
		game := mkdir(t, filepath.Join(home, "work", "game"))
		t.Chdir(game)
		export(t, ".", exDoor)
		if err := os.Remove(filepath.Join(game, "assets", "images", "door.png")); err != nil {
			t.Fatal(err)
		}
		export(t, ".")
		wantDoorIn(t, game)
	})
}

func TestExportGameName(t *testing.T) {
	t.Run("a_plain_name_is_a_folder_in_the_games_folder_not_the_working_folder", func(t *testing.T) {
		home := setupExport(t)
		// a folder called demo in the working folder too: the name is not a path.
		local := mkdir(t, filepath.Join(home, "work", "demo"))
		t.Chdir(filepath.Join(home, "work"))
		export(t, "demo", exDoor)
		wantDoorIn(t, filepath.Join(home, "games", "demo"))
		if _, err := os.Stat(filepath.Join(local, "assets")); err == nil {
			t.Errorf("burk export demo wrote into ./demo/assets, want it to use the games folder")
		}
	})
}

func TestExportGameMissing(t *testing.T) {
	// what the error must name is the absolute folder burk tried.
	cases := []struct {
		name  string
		arg   string
		tried func(home string) string
	}{
		{"a_missing_dot_slash_path_is_refused_naming_the_path_it_tried", "./nope",
			func(home string) string { return filepath.Join(home, "work", "nope") }},
		{"a_missing_dot_dot_slash_path_is_refused_naming_the_path_it_tried", "../nope",
			func(home string) string { return filepath.Join(home, "nope") }},
		{"a_missing_tilde_path_is_refused_naming_the_path_it_tried", "~/x/nope",
			func(home string) string { return filepath.Join(home, "x", "nope") }},
		{"a_missing_plain_name_is_refused_naming_games_slash_name", "nope",
			func(home string) string { return filepath.Join(home, "games", "nope") }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := setupExport(t)
			t.Chdir(mkdir(t, filepath.Join(home, "work")))
			before := tree(t, home)
			_, stderr, err := runBoth(t, "export", c.arg, exDoor)
			if err == nil {
				t.Fatalf("burk export %s succeeded, want it refused\n%s", c.arg, stderr)
			}
			if want := c.tried(home); !strings.Contains(err.Error(), want) {
				t.Errorf("burk export %s's error %q does not name %s", c.arg, err, want)
			}
			after := slices.DeleteFunc(tree(t, home), func(f string) bool { return strings.HasPrefix(f, ".cache/") })
			before = slices.DeleteFunc(before, func(f string) bool { return strings.HasPrefix(f, ".cache/") })
			if !slices.Equal(after, before) {
				t.Errorf("a refused burk export %s wrote outside the cache:\nbefore %q\nafter  %q", c.arg, before, after)
			}
		})
	}

	t.Run("a_path_to_a_file_is_refused_naming_it", func(t *testing.T) {
		home := setupExport(t)
		work := mkdir(t, filepath.Join(home, "work"))
		if err := os.WriteFile(filepath.Join(work, "game"), []byte("not a folder"), 0o644); err != nil {
			t.Fatal(err)
		}
		t.Chdir(work)
		_, stderr, err := runBoth(t, "export", "./game", exDoor)
		if err == nil {
			t.Fatalf("burk export ./game succeeded on a file, want it refused\n%s", stderr)
		}
		if want := filepath.Join(work, "game"); !strings.Contains(err.Error(), want) {
			t.Errorf("burk export ./game's error %q does not name %s", err, want)
		}
	})
}
