package packfs

import (
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"

	"burk/testkit"
)

var files = []testkit.File{
	{Path: "License.txt", Data: []byte("cc0")},
	{Path: "Audio/door_open.ogg", Data: []byte(strings.Repeat("ogg ", 500))},
	{Path: "Audio/Deep/step.wav", Data: []byte("wav bytes"), Stored: true},
}

func TestOpen(t *testing.T) {
	cases := []struct {
		name  string
		write func(t *testing.T, dir string) string // returns the path to open
	}{
		{"a_folder_opens_as_fs_fs", func(t *testing.T, dir string) string {
			p := filepath.Join(dir, "kevin-macleod")
			testkit.WriteFiles(t, p, files...)
			return p
		}},
		{"a_zip_opens_as_fs_fs_deflated_and_stored", func(t *testing.T, dir string) string {
			p := filepath.Join(dir, "pack.zip")
			testkit.WriteZip(t, p, files...)
			return p
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := c.write(t, t.TempDir())
			fsys, err := Open(path)
			if err != nil {
				t.Fatalf("Open(%s): %v", path, err)
			}
			defer func() {
				if err := fsys.Close(); err != nil {
					t.Errorf("Close: %v", err)
				}
			}()
			for _, f := range files {
				got, err := fs.ReadFile(fsys, f.Path)
				if err != nil {
					t.Errorf("ReadFile(%s): %v", f.Path, err)
					continue
				}
				if string(got) != string(f.Data) {
					t.Errorf("ReadFile(%s) = %q, want %q", f.Path, got, f.Data)
				}
			}
			var walked []string
			err = fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
				if err != nil {
					return err
				}
				if !d.IsDir() {
					walked = append(walked, p)
				}
				return nil
			})
			if err != nil {
				t.Fatalf("WalkDir: %v", err)
			}
			sort.Strings(walked)
			want := []string{"Audio/Deep/step.wav", "Audio/door_open.ogg", "License.txt"}
			if !reflect.DeepEqual(walked, want) {
				t.Errorf("WalkDir found %q, want %q", walked, want)
			}
		})
	}
}

func TestOpenFails(t *testing.T) {
	cases := []struct {
		name  string
		write func(t *testing.T, dir string) string
	}{
		{"a_missing_path_is_an_error_naming_it", func(t *testing.T, dir string) string {
			return filepath.Join(dir, "gone.zip")
		}},
		{"a_file_that_is_not_a_zip_is_an_error_naming_it", func(t *testing.T, dir string) string {
			p := filepath.Join(dir, "fake.zip")
			if err := os.WriteFile(p, []byte("not a zip"), 0o644); err != nil {
				t.Fatal(err)
			}
			return p
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := c.write(t, t.TempDir())
			fsys, err := Open(path)
			if err == nil {
				fsys.Close()
				t.Fatalf("Open(%s) succeeded, want an error", path)
			}
			if !strings.Contains(err.Error(), path) {
				t.Errorf("Open(%s) = %q, want it to name the path", path, err)
			}
		})
	}
}
