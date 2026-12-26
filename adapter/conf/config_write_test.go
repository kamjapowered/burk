package conf

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// written writes c at path with WriteConfig and returns the file's bytes.
func written(t *testing.T, path string, c Config) []byte {
	t.Helper()
	if err := WriteConfig(path, c); err != nil {
		t.Fatalf("WriteConfig: %v", err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func keysOf(t *testing.T, data []byte) []string {
	t.Helper()
	var doc map[string]json.RawMessage
	if err := json.Unmarshal(data, &doc); err != nil {
		t.Fatalf("config.json is not a json object: %v: %s", err, data)
	}
	var keys []string
	for k := range doc {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

func TestWriteConfig(t *testing.T) {
	full := Config{Roots: []string{"~/a", "/srv/b"}, Games: "~/games", Theme: "light", HideDotfiles: true, AudioTrimDB: -40}

	t.Run("what_is_written_is_read_back_and_paths_stay_as_written", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "config.json")
		written(t, path, full)
		got, err := ReadConfig(path)
		if err != nil || !reflect.DeepEqual(got, full) {
			t.Errorf("ReadConfig = %+v, %v, want %+v", got, err, full)
		}
	})

	t.Run("the_folder_is_created", func(t *testing.T) {
		written(t, filepath.Join(t.TempDir(), "not", "yet", "config.json"), full)
	})

	t.Run("the_json_is_indented_for_the_owner_to_edit_and_ends_in_a_newline", func(t *testing.T) {
		data := written(t, filepath.Join(t.TempDir(), "config.json"), full)
		if !strings.Contains(string(data), "\n  \"roots\"") || !bytes.HasSuffix(data, []byte("\n")) {
			t.Errorf("config.json = %q", data)
		}
		if got, want := keysOf(t, data), []string{"audio_trim_db", "games", "hide_dotfiles", "roots", "theme"}; !slices.Equal(got, want) {
			t.Errorf("keys %q, want %q", got, want)
		}
	})

	t.Run("an_empty_theme_is_left_out_and_no_roots_is_an_empty_list", func(t *testing.T) {
		data := written(t, filepath.Join(t.TempDir(), "config.json"), Config{Games: "~/g"})
		if got := keysOf(t, data); slices.Contains(got, "theme") || !slices.Contains(got, "hide_dotfiles") {
			t.Errorf("keys %q, want hide_dotfiles and no theme", got)
		}
		if !strings.Contains(string(data), `"roots": []`) {
			t.Errorf("config.json = %s, want roots []", data)
		}
	})

	t.Run("each_known_theme_is_written", func(t *testing.T) {
		for _, theme := range []string{"system", "dark", "light"} {
			path := filepath.Join(t.TempDir(), "config.json")
			written(t, path, Config{Theme: theme})
			if got, err := ReadConfig(path); err != nil || got.Theme != theme {
				t.Errorf("theme %q read back as %q, %v", theme, got.Theme, err)
			}
		}
	})

	t.Run("an_unknown_theme_is_refused_and_the_file_is_left_as_it_was", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "config.json")
		before := written(t, path, full)
		err := WriteConfig(path, Config{Theme: "sepia"})
		if err == nil || !strings.Contains(err.Error(), "sepia") {
			t.Errorf("WriteConfig with theme sepia: %v, want an error naming it", err)
		}
		if after, _ := os.ReadFile(path); !bytes.Equal(before, after) {
			t.Errorf("the refused write changed config.json to %s", after)
		}
	})

	// a hard link keeps the old file's inode: a write in place changes it, a
	// rename over it does not.
	t.Run("the_file_is_replaced_whole_and_no_temp_file_is_left", func(t *testing.T) {
		dir := t.TempDir()
		path := filepath.Join(dir, "config.json")
		before := written(t, path, full)
		link := filepath.Join(t.TempDir(), "old.json")
		if err := os.Link(path, link); err != nil {
			t.Fatal(err)
		}
		written(t, path, Config{Games: "~/other"})
		if old, _ := os.ReadFile(link); !bytes.Equal(old, before) {
			t.Errorf("config.json was rewritten in place: the old file now holds %s", old)
		}
		entries, err := os.ReadDir(dir)
		if err != nil || len(entries) != 1 {
			t.Errorf("the config folder holds %v, %v, want config.json alone", entries, err)
		}
	})
}
