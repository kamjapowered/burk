package cmd

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"burk/testkit"
)

// isolate points HOME and the xdg folders at a temp dir, so no test touches
// ~/.config/burk or ~/.cache/burk. it returns the temp home.
func isolate(t *testing.T) string {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(home, ".config"))
	t.Setenv("XDG_CACHE_HOME", filepath.Join(home, ".cache"))
	return home
}

// configPath is where burk reads config.json under the temp home.
func configPath(home string) string {
	return filepath.Join(home, ".config", "burk", "config.json")
}

func writeConfig(t *testing.T, home, json string) {
	t.Helper()
	p := configPath(home)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(json), 0o644); err != nil {
		t.Fatal(err)
	}
}

// writeRoot builds a root at dir: a loose file, a zip, and a folder holding a
// file and a zip of its own. it returns the expected `burk packs` lines.
func writeRoot(t *testing.T, dir string) []string {
	t.Helper()
	name := filepath.Base(dir)
	loose := testkit.WriteFiles(t, dir, testkit.File{Path: "coupon-codes.txt", Data: []byte("abc")})
	top := testkit.WriteZip(t, filepath.Join(dir, "psx-nature.zip"),
		testkit.File{Path: "Textures/grass.png", Data: []byte("png")})
	folder := testkit.WriteFiles(t, filepath.Join(dir, "kevin-macleod"),
		testkit.File{Path: "track.ogg", Data: []byte("ogg data")},
		testkit.File{Path: "sub/License.txt", Data: []byte("cc-by")})
	inner := testkit.WriteZip(t, filepath.Join(dir, "kevin-macleod", "bonus", "extra.zip"),
		testkit.File{Path: "extra.ogg", Data: []byte("more ogg")})
	return []string{
		fmt.Sprintf("%s  %s  loose  %d", name, name, loose),
		fmt.Sprintf("%s/kevin-macleod  kevin-macleod  folder  %d", name, folder),
		fmt.Sprintf("%s/kevin-macleod/bonus/extra.zip  extra  zip  %d", name, inner),
		fmt.Sprintf("%s/psx-nature.zip  psx-nature  zip  %d", name, top),
	}
}

// run runs burk with args and returns stdout and the error.
func run(t *testing.T, args ...string) (string, error) {
	t.Helper()
	var out, errOut bytes.Buffer
	err := Execute("test", args, &out, &errOut)
	return out.String(), err
}

func lines(s string) []string {
	s = strings.TrimRight(s, "\n")
	if s == "" {
		return nil
	}
	return strings.Split(s, "\n")
}

func TestConfig(t *testing.T) {
	t.Run("config_json_roots_are_read_and_tilde_expanded", func(t *testing.T) {
		home := isolate(t)
		want := writeRoot(t, filepath.Join(home, "packs"))
		writeConfig(t, home, `{"roots": ["~/packs"], "games": "~/games"}`)
		out, err := run(t, "packs")
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		if got := lines(out); strings.Join(got, "\n") != strings.Join(want, "\n") {
			t.Errorf("burk packs printed\n%s\nwant\n%s", out, strings.Join(want, "\n"))
		}
	})
	t.Run("every_configured_root_is_scanned", func(t *testing.T) {
		home := isolate(t)
		a := writeRoot(t, filepath.Join(home, "zipped"))
		b := writeRoot(t, filepath.Join(home, "sorted"))
		writeConfig(t, home, `{"roots": ["~/zipped", "~/sorted"], "games": "~/games"}`)
		out, err := run(t, "packs")
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		got := lines(out)
		for _, w := range append(a, b...) {
			if !contains(got, w) {
				t.Errorf("burk packs printed\n%s\nwant a line %q", out, w)
			}
		}
		if len(got) != len(a)+len(b) {
			t.Errorf("burk packs printed %d lines, want %d", len(got), len(a)+len(b))
		}
	})
	t.Run("a_missing_config_says_how_to_write_one", func(t *testing.T) {
		home := isolate(t)
		_, err := run(t, "packs")
		if err == nil {
			t.Fatal("burk packs with no config.json succeeded, want an error")
		}
		for _, want := range []string{configPath(home), `"roots"`, `"games"`} {
			if !strings.Contains(err.Error(), want) {
				t.Errorf("burk packs with no config.json said %q, want it to contain %s", err, want)
			}
		}
	})
	t.Run("root_flag_replaces_the_roots", func(t *testing.T) {
		home := isolate(t)
		writeRoot(t, filepath.Join(home, "packs"))
		want := writeRoot(t, filepath.Join(home, "other"))
		writeConfig(t, home, `{"roots": ["~/packs"], "games": "~/games"}`)
		out, err := run(t, "packs", "--root", filepath.Join(home, "other"))
		if err != nil {
			t.Fatalf("burk packs --root: %v", err)
		}
		if got := lines(out); strings.Join(got, "\n") != strings.Join(want, "\n") {
			t.Errorf("burk packs --root printed\n%s\nwant\n%s", out, strings.Join(want, "\n"))
		}
	})
	t.Run("root_flag_needs_no_config_json", func(t *testing.T) {
		home := isolate(t)
		want := writeRoot(t, filepath.Join(home, "other"))
		out, err := run(t, "packs", "--root", filepath.Join(home, "other"))
		if err != nil {
			t.Fatalf("burk packs --root with no config.json: %v", err)
		}
		if got := lines(out); strings.Join(got, "\n") != strings.Join(want, "\n") {
			t.Errorf("burk packs --root printed\n%s\nwant\n%s", out, strings.Join(want, "\n"))
		}
	})
	t.Run("two_roots_with_the_same_folder_name_are_refused_naming_both", func(t *testing.T) {
		home := isolate(t)
		writeRoot(t, filepath.Join(home, "a", "assets"))
		writeRoot(t, filepath.Join(home, "b", "assets"))
		writeConfig(t, home, `{"roots": ["~/a/assets", "~/b/assets"], "games": "~/games"}`)
		_, err := run(t, "packs")
		if err == nil {
			t.Fatal("burk packs with two roots named assets succeeded, want an error")
		}
		for _, want := range []string{filepath.Join(home, "a", "assets"), filepath.Join(home, "b", "assets")} {
			if !strings.Contains(err.Error(), want) {
				t.Errorf("burk packs said %q, want it to name %s", err, want)
			}
		}
	})
}

func TestPacksCommand(t *testing.T) {
	t.Run("packs_prints_key_name_kind_size", func(t *testing.T) {
		home := isolate(t)
		want := writeRoot(t, filepath.Join(home, "assets"))
		out, err := run(t, "packs", "--root", filepath.Join(home, "assets"))
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		if got := lines(out); strings.Join(got, "\n") != strings.Join(want, "\n") {
			t.Errorf("burk packs printed\n%s\nwant\n%s", out, strings.Join(want, "\n"))
		}
	})
	t.Run("packs_json_prints_the_same_packs", func(t *testing.T) {
		home := isolate(t)
		want := writeRoot(t, filepath.Join(home, "assets"))
		out, err := run(t, "packs", "--json", "--root", filepath.Join(home, "assets"))
		if err != nil {
			t.Fatalf("burk packs --json: %v", err)
		}
		var doc struct {
			Packs []struct {
				Key  string `json:"key"`
				Name string `json:"name"`
				Kind string `json:"kind"`
				Size int64  `json:"size"`
			} `json:"packs"`
		}
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("burk packs --json printed %q: %v", out, err)
		}
		var got []string
		for _, p := range doc.Packs {
			got = append(got, fmt.Sprintf("%s  %s  %s  %d", p.Key, p.Name, p.Kind, p.Size))
		}
		if strings.Join(got, "\n") != strings.Join(want, "\n") {
			t.Errorf("burk packs --json held\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
		}
	})
	t.Run("an_empty_root_prints_no_packs", func(t *testing.T) {
		home := isolate(t)
		empty := filepath.Join(home, "empty")
		if err := os.MkdirAll(empty, 0o755); err != nil {
			t.Fatal(err)
		}
		out, err := run(t, "packs", "--root", empty)
		if err != nil {
			t.Fatalf("burk packs on an empty root: %v", err)
		}
		if out != "" {
			t.Errorf("burk packs on an empty root printed %q, want nothing", out)
		}
	})
}

func contains(list []string, s string) bool {
	for _, l := range list {
		if l == s {
			return true
		}
	}
	return false
}
