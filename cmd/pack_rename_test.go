package cmd

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"burk/testkit"
)

// the three files before a rename of r/a.zip, compact so that any rewrite
// shows.
var renameFiles = map[string]string{
	"licences.json": `{"r/a.zip":{"file":"L.txt"},"r/a.zip!/in.zip":{"none":true},"r/pack-a2":{"none":true}}`,
	"tags.json":     `{"r/a.zip":["pack"],"r/a.zip!/door.png":["door"],"r/a.zip2!/door.png":["other"]}`,
	"shortlists.json": `{"doors":{"note":"n","created_at":"2026-12-24T10:00:00Z","closed":true,"items":[` +
		`{"locator":"r/a.zip!/door.png","status":"picked"},{"locator":"r/a.zip2!/door.png","status":"pending"}]}}`,
}

// renameHome writes files into a temp XDG_CONFIG_HOME and returns burk's
// folder in it. there is no config.json and no pack: a rename needs neither.
func renameHome(t *testing.T, files map[string]string) string {
	t.Helper()
	home := isolate(t)
	xdg := filepath.Join(home, "xdg")
	t.Setenv("XDG_CONFIG_HOME", xdg)
	dir := filepath.Join(xdg, "burk")
	for name, data := range files {
		testkit.WriteFiles(t, dir, testkit.File{Path: name, Data: []byte(data)})
	}
	return dir
}

func jsonOf(t *testing.T, data []byte) any {
	t.Helper()
	var v any
	if err := json.Unmarshal(data, &v); err != nil {
		t.Fatalf("%q: %v", data, err)
	}
	return v
}

// holds fails t unless dir's file name holds the json want.
func holds(t *testing.T, dir, name, want string) {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(jsonOf(t, data), jsonOf(t, []byte(want))) {
		t.Errorf("%s holds\n%s\nwant\n%s", name, data, want)
	}
}

// same fails t unless every file of files is byte for byte as written.
func same(t *testing.T, dir string, files map[string]string) {
	t.Helper()
	for name, want := range files {
		if got, err := os.ReadFile(filepath.Join(dir, name)); err != nil || string(got) != want {
			t.Errorf("%s holds %q (%v), want it untouched: %q", name, got, err, want)
		}
	}
}

// pack-a is renamed, pack-a2 beside it is another pack.
func TestPackRename(t *testing.T) {
	t.Run("all_three_files_move_to_the_new_key", func(t *testing.T) {
		dir := renameHome(t, renameFiles)
		out, err := run(t, "pack-rename", "r/a.zip", "r/b.zip")
		if err != nil {
			t.Fatalf("burk pack-rename: %v", err)
		}
		want := "old  r/a.zip\nnew  r/b.zip\nlicences  2\ntags  2\nshortlists  1\n"
		if out != want {
			t.Errorf("burk pack-rename printed\n%s\nwant\n%s", out, want)
		}
		holds(t, dir, "licences.json", `{"r/b.zip":{"file":"L.txt"},"r/b.zip!/in.zip":{"none":true},"r/pack-a2":{"none":true}}`)
		holds(t, dir, "tags.json", `{"r/b.zip":["pack"],"r/b.zip!/door.png":["door"],"r/a.zip2!/door.png":["other"]}`)
		holds(t, dir, "shortlists.json", `{"doors":{"note":"n","created_at":"2026-12-24T10:00:00Z","closed":true,"items":[`+
			`{"locator":"r/b.zip!/door.png","status":"picked"},{"locator":"r/a.zip2!/door.png","status":"pending"}]}}`)
	})
	t.Run("an_unrelated_key_with_the_same_prefix_is_untouched", func(t *testing.T) {
		dir := renameHome(t, map[string]string{"tags.json": `{"r/pack-a":["one"],"r/pack-a2":["two"],"r/pack-a2!/x":["x"]}`})
		if _, err := run(t, "pack-rename", "r/pack-a", "r/pack-b"); err != nil {
			t.Fatalf("burk pack-rename: %v", err)
		}
		holds(t, dir, "tags.json", `{"r/pack-b":["one"],"r/pack-a2":["two"],"r/pack-a2!/x":["x"]}`)
	})
	t.Run("a_dry_run_counts_and_leaves_the_files_untouched", func(t *testing.T) {
		dir := renameHome(t, renameFiles)
		out, err := run(t, "pack-rename", "r/a.zip", "r/b.zip", "--dry-run")
		if err != nil {
			t.Fatalf("burk pack-rename --dry-run: %v", err)
		}
		want := "old  r/a.zip\nnew  r/b.zip\nlicences  2\ntags  2\nshortlists  1\ndry run  nothing written\n"
		if out != want {
			t.Errorf("burk pack-rename --dry-run printed\n%s\nwant\n%s", out, want)
		}
		same(t, dir, renameFiles)
	})
	for _, dry := range []bool{false, true} {
		name := "json_holds_the_keys_and_counts"
		args := []string{"pack-rename", "r/a.zip", "r/b.zip", "--json"}
		if dry {
			name, args = "json_of_a_dry_run_says_so", append(args, "--dry-run")
		}
		t.Run(name, func(t *testing.T) {
			renameHome(t, renameFiles)
			out, err := run(t, args...)
			if err != nil {
				t.Fatalf("burk pack-rename --json: %v", err)
			}
			want := `{"old":"r/a.zip","new":"r/b.zip","dry_run":false,"licences":2,"tags":2,"shortlists":1}`
			if dry {
				want = strings.Replace(want, "false", "true", 1)
			}
			if !reflect.DeepEqual(jsonOf(t, []byte(out)), jsonOf(t, []byte(want))) {
				t.Errorf("burk pack-rename --json printed\n%s\nwant %s", out, want)
			}
		})
	}
	for _, c := range []struct{ name, file, data string }{
		{"a_conflict_in_licences_leaves_all_three_files_untouched", "licences.json",
			`{"r/a.zip":{"file":"L.txt"},"r/b.zip!/in.zip":{"none":true}}`},
		{"a_conflict_in_tags_leaves_all_three_files_untouched", "tags.json",
			`{"r/a.zip":["pack"],"r/b.zip!/door.png":["door"]}`},
	} {
		t.Run(c.name, func(t *testing.T) {
			files := map[string]string{}
			for name, data := range renameFiles {
				files[name] = data
			}
			files[c.file] = c.data
			dir := renameHome(t, files)
			out, err := run(t, "pack-rename", "r/a.zip", "r/b.zip")
			if err == nil || !strings.Contains(err.Error(), "r/b.zip") {
				t.Errorf("burk pack-rename = %v, printing %q; want an error naming r/b.zip", err, out)
			}
			same(t, dir, files)
		})
	}
	for _, c := range []struct{ name, old, new string }{
		{"an_empty_key_is_refused", "r/a.zip", ""},
		{"identical_keys_are_refused", "r/a.zip", "r/a.zip"},
	} {
		t.Run(c.name, func(t *testing.T) {
			dir := renameHome(t, renameFiles)
			_, err := run(t, "pack-rename", c.old, c.new)
			if err == nil || strings.Contains(err.Error(), "not implemented") {
				t.Errorf("burk pack-rename %q %q = %v, want it refused", c.old, c.new, err)
			}
			same(t, dir, renameFiles)
		})
	}
	t.Run("pack_files_on_disk_are_never_touched", func(t *testing.T) {
		renameHome(t, renameFiles)
		packs := t.TempDir()
		testkit.WriteZip(t, filepath.Join(packs, "a.zip"), stored("door.png", "png"))
		before := filesUnder(t, packs)
		t.Chdir(packs)
		if _, err := run(t, "pack-rename", "r/a.zip", "r/b.zip"); err != nil {
			t.Fatalf("burk pack-rename: %v", err)
		}
		if filesUnder(t, packs) != before {
			t.Error("burk pack-rename changed a pack file")
		}
	})
}
