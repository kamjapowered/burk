package conf

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestReadConfig(t *testing.T) {
	cases := []struct {
		name string
		json string
		want Config
	}{
		{"config_json_is_read",
			`{"roots": ["~/piwa/kamjapowered/assets", "/srv/sorted"], "games": "~/piwa/kamjapowered/games"}`,
			Config{Roots: []string{"~/piwa/kamjapowered/assets", "/srv/sorted"}, Games: "~/piwa/kamjapowered/games", HideDotfiles: true, AudioTrimDB: -40}},
		{"paths_are_returned_as_written_for_cmd_to_resolve",
			`{"roots": ["~/a"], "games": "~/g"}`,
			Config{Roots: []string{"~/a"}, Games: "~/g", HideDotfiles: true, AudioTrimDB: -40}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "config.json")
			if err := os.WriteFile(path, []byte(c.json), 0o644); err != nil {
				t.Fatal(err)
			}
			got, err := ReadConfig(path)
			if err != nil {
				t.Fatalf("ReadConfig: %v", err)
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Errorf("ReadConfig = %+v, want %+v", got, c.want)
			}
		})
	}
}

func TestReadConfigFails(t *testing.T) {
	t.Run("a_missing_file_is_not_exist_naming_the_path", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "config.json")
		_, err := ReadConfig(path)
		if !errors.Is(err, fs.ErrNotExist) {
			t.Fatalf("ReadConfig(missing) = %v, want an error wrapping fs.ErrNotExist", err)
		}
		if !strings.Contains(err.Error(), path) {
			t.Errorf("ReadConfig(missing) = %q, want it to name %s", err, path)
		}
	})
	t.Run("broken_json_is_an_error_naming_the_path", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "config.json")
		if err := os.WriteFile(path, []byte(`{"roots": [`), 0o644); err != nil {
			t.Fatal(err)
		}
		_, err := ReadConfig(path)
		if err == nil {
			t.Fatal("ReadConfig(broken) succeeded, want an error")
		}
		if !strings.Contains(err.Error(), path) {
			t.Errorf("ReadConfig(broken) = %q, want it to name %s", err, path)
		}
	})
}
