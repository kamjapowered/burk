package packfs_test

import (
	"hash/crc32"
	"io/fs"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"

	"burk/adapter/packfs"
	"burk/domain/port"
	"burk/testkit"
)

// entriesOf is what a zip of files lists: its files, not its folders, with
// their uncompressed size and crc32, sorted by path.
func entriesOf(files ...testkit.File) []port.Entry {
	var out []port.Entry
	for _, f := range files {
		if strings.HasSuffix(f.Path, "/") {
			continue
		}
		out = append(out, port.Entry{Path: f.Path, Size: int64(len(f.Data)), CRC32: crc32.ChecksumIEEE(f.Data)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out
}

func sortedEntries(t *testing.T, z port.Zip) []port.Entry {
	t.Helper()
	got, err := z.Entries()
	if err != nil {
		t.Fatalf("Entries: %v", err)
	}
	sort.Slice(got, func(i, j int) bool { return got[i].Path < got[j].Path })
	return got
}

func openRoot(t *testing.T, dir string) port.FS {
	t.Helper()
	root, err := packfs.Opener{}.OpenRoot(dir)
	if err != nil {
		t.Fatalf("OpenRoot(%s): %v", dir, err)
	}
	t.Cleanup(func() { root.Close() })
	return root
}

func openZip(t *testing.T, fsys fs.FS, name string) port.Zip {
	t.Helper()
	z, err := packfs.Opener{}.OpenZip(fsys, name)
	if err != nil {
		t.Fatalf("OpenZip(%s): %v", name, err)
	}
	t.Cleanup(func() {
		if err := z.Close(); err != nil {
			t.Errorf("Close(%s): %v", name, err)
		}
	})
	return z
}

func TestOpenZip(t *testing.T) {
	inner := []testkit.File{
		{Path: "foo.png", Data: []byte("png bytes")},
		{Path: "sfx/", Data: nil},
		{Path: "sfx/deep.wav", Data: []byte(strings.Repeat("wav ", 300)), Stored: true},
	}
	outer := []testkit.File{
		{Path: "Audio/", Data: nil},
		{Path: "Audio/footstep_grass.ogg", Data: []byte(strings.Repeat("ogg ", 500))},
		{Path: "Sprites/tree.png", Data: []byte("tree png"), Stored: true},
		testkit.Placeholder("Unity/kit.unitypackage"),
		{Path: "2D assets/Foo Bar.zip", Data: testkit.ZipBytes(t, inner...)},
		{Path: "2D assets/Stored.zip", Data: testkit.ZipBytes(t, inner...), Stored: true},
	}
	cases := []struct {
		name  string
		files []testkit.File // what the opened zip holds
		open  func(t *testing.T, dir string) port.Zip
	}{
		{"a_zip_in_a_root_lists_its_entries_with_size_and_crc32", outer, func(t *testing.T, dir string) port.Zip {
			testkit.WriteZip(t, filepath.Join(dir, "kevin-macleod", "kenney.zip"), outer...)
			return openZip(t, openRoot(t, dir), "kevin-macleod/kenney.zip")
		}},
		{"a_deflated_zip_inside_a_zip_opens_from_memory", inner, func(t *testing.T, dir string) port.Zip {
			testkit.WriteZip(t, filepath.Join(dir, "kenney.zip"), outer...)
			return openZip(t, openZip(t, openRoot(t, dir), "kenney.zip"), "2D assets/Foo Bar.zip")
		}},
		{"a_stored_zip_inside_a_zip_opens_from_memory", inner, func(t *testing.T, dir string) port.Zip {
			testkit.WriteZip(t, filepath.Join(dir, "kenney.zip"), outer...)
			return openZip(t, openZip(t, openRoot(t, dir), "kenney.zip"), "2D assets/Stored.zip")
		}},
		{"a_zip_inside_a_nested_zip_opens_too", inner, func(t *testing.T, dir string) port.Zip {
			middle := testkit.ZipBytes(t, testkit.File{Path: "deeper/inner.zip", Data: testkit.ZipBytes(t, inner...)})
			testkit.WriteZip(t, filepath.Join(dir, "kenney.zip"), testkit.File{Path: "middle.zip", Data: middle})
			mid := openZip(t, openZip(t, openRoot(t, dir), "kenney.zip"), "middle.zip")
			return openZip(t, mid, "deeper/inner.zip")
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			z := c.open(t, t.TempDir())
			if got, want := sortedEntries(t, z), entriesOf(c.files...); !reflect.DeepEqual(got, want) {
				t.Errorf("Entries =\n%+v\nwant\n%+v", got, want)
			}
			for _, f := range c.files {
				if strings.HasSuffix(f.Path, "/") {
					continue
				}
				got, err := fs.ReadFile(z, f.Path)
				if err != nil || string(got) != string(f.Data) {
					t.Errorf("ReadFile(%s) = %d bytes, %v; want its %d bytes", f.Path, len(got), err, len(f.Data))
				}
			}
		})
	}
}

func TestEntries(t *testing.T) {
	t.Run("entries_come_from_the_table_of_contents_without_decompressing", func(t *testing.T) {
		files := []testkit.File{
			{Path: "fine.png", Data: []byte("fine")},
			{Path: "broken.ogg", Data: []byte(strings.Repeat("ogg ", 100)), Corrupt: true},
		}
		dir := t.TempDir()
		testkit.WriteZip(t, filepath.Join(dir, "pack.zip"), files...)
		z := openZip(t, openRoot(t, dir), "pack.zip")
		if got, want := sortedEntries(t, z), entriesOf(files...); !reflect.DeepEqual(got, want) {
			t.Errorf("Entries =\n%+v\nwant\n%+v", got, want)
		}
	})
}

func TestOpenRoot(t *testing.T) {
	cases := []struct {
		name  string
		write func(t *testing.T, dir string) string
	}{
		{"a_missing_root_is_an_error_naming_it", func(t *testing.T, dir string) string {
			return filepath.Join(dir, "gone")
		}},
		{"a_root_that_is_a_zip_is_an_error_naming_it", func(t *testing.T, dir string) string {
			p := filepath.Join(dir, "pack.zip")
			testkit.WriteZip(t, p, testkit.File{Path: "a.png", Data: []byte("png")})
			return p
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := c.write(t, t.TempDir())
			root, err := packfs.Opener{}.OpenRoot(path)
			if err == nil {
				root.Close()
				t.Fatalf("OpenRoot(%s) succeeded, want an error", path)
			}
			if !strings.Contains(err.Error(), path) {
				t.Errorf("OpenRoot(%s) = %q, want it to name the path", path, err)
			}
		})
	}
	t.Run("a_folder_opens_as_a_root", func(t *testing.T) {
		dir := t.TempDir()
		testkit.WriteFiles(t, dir, testkit.File{Path: "kevin-macleod/track.ogg", Data: []byte("ogg")})
		got, err := fs.ReadFile(openRoot(t, dir), "kevin-macleod/track.ogg")
		if err != nil || string(got) != "ogg" {
			t.Errorf("ReadFile = %q, %v; want ogg", got, err)
		}
	})
}
