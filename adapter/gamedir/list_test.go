package gamedir

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// TestList is the game picker's list: the games folder's folders, by name.
func TestList(t *testing.T) {
	t.Run("the_games_are_the_folders_in_the_games_folder_sorted_by_name", func(t *testing.T) {
		dir := t.TempDir()
		for _, game := range []string{"zelda-like", "demo", "Asteroids"} {
			if err := os.MkdirAll(filepath.Join(dir, game, "assets"), 0o755); err != nil {
				t.Fatal(err)
			}
		}
		got, err := Games(dir).List()
		if err != nil {
			t.Fatalf("List: %v", err)
		}
		if want := []string{"Asteroids", "demo", "zelda-like"}; !slices.Equal(got, want) {
			t.Errorf("List = %q, want %q", got, want)
		}
	})

	t.Run("a_file_and_a_dot_folder_are_not_games", func(t *testing.T) {
		dir := t.TempDir()
		for _, d := range []string{"demo", ".git", ".trash/old"} {
			if err := os.MkdirAll(filepath.Join(dir, d), 0o755); err != nil {
				t.Fatal(err)
			}
		}
		if err := os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("ideas"), 0o644); err != nil {
			t.Fatal(err)
		}
		got, err := Games(dir).List()
		if err != nil {
			t.Fatalf("List: %v", err)
		}
		if want := []string{"demo"}; !slices.Equal(got, want) {
			t.Errorf("List = %q, want %q: no file, no dot folder", got, want)
		}
	})

	t.Run("an_empty_games_folder_lists_no_game_and_no_error", func(t *testing.T) {
		got, err := Games(t.TempDir()).List()
		if err != nil || len(got) != 0 {
			t.Errorf("List = %q, %v, want none and no error", got, err)
		}
	})

	t.Run("a_symlink_to_a_folder_is_a_game", func(t *testing.T) {
		dir := t.TempDir()
		elsewhere := t.TempDir()
		if err := os.Symlink(elsewhere, filepath.Join(dir, "linked")); err != nil {
			t.Fatal(err)
		}
		got, err := Games(dir).List()
		if err != nil {
			t.Fatalf("List: %v", err)
		}
		if want := []string{"linked"}; !slices.Equal(got, want) {
			t.Errorf("List = %q, want %q: Open follows the link, so List does", got, want)
		}
	})

	t.Run("a_games_folder_that_does_not_exist_is_an_error_naming_it", func(t *testing.T) {
		dir := filepath.Join(t.TempDir(), "no-games")
		got, err := Games(dir).List()
		if err == nil || !strings.Contains(err.Error(), dir) {
			t.Errorf("List = %q, %v, want an error naming %s", got, err, dir)
		}
	})
}
