package packfs_test

import (
	"io/fs"
	"path/filepath"
	"reflect"
	"testing"
	"unicode/utf8"

	"burk/testkit"
)

// a zip written by an old tool: names without the utf-8 flag, some of them
// cp437 bytes that are not valid utf-8.
var (
	cp437Inner = []testkit.File{
		{Path: "door_a\xa4o.png", Data: []byte("png año"), NonUTF8: true},
	}
	cp437Outer = func(t *testing.T) []testkit.File {
		return []testkit.File{
			{Path: "M\x81ll/door_\x9c\xa4.png", Data: []byte("png müll"), NonUTF8: true},
			{Path: "Grün/door.png", Data: []byte("png grün"), NonUTF8: true},
			{Path: "Roguelike Pack (15\x81).zip", Data: testkit.ZipBytes(t, cp437Inner...), NonUTF8: true},
		}
	}
)

func TestOpenZipCP437(t *testing.T) {
	cases := []struct {
		name  string
		entry string // the name it is listed and read by
		data  string
	}{
		{"a_cp437_name_is_listed_and_read_decoded", "Müll/door_£ñ.png", "png müll"},
		{"a_valid_utf_8_name_without_the_flag_is_left_alone", "Grün/door.png", "png grün"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := t.TempDir()
			testkit.WriteZip(t, filepath.Join(dir, "old.zip"), cp437Outer(t)...)
			z := openZip(t, openRoot(t, dir), "old.zip")
			var found bool
			for _, e := range sortedEntries(t, z) {
				found = found || e.Path == c.entry
			}
			if !found {
				t.Errorf("Entries = %+v, want one at %q", sortedEntries(t, z), c.entry)
			}
			got, err := fs.ReadFile(z, c.entry)
			if err != nil || string(got) != c.data {
				t.Errorf("ReadFile(%q) = %q, %v; want %q", c.entry, got, err, c.data)
			}
		})
	}
	t.Run("every_listed_name_is_valid_utf_8", func(t *testing.T) {
		dir := t.TempDir()
		testkit.WriteZip(t, filepath.Join(dir, "old.zip"), cp437Outer(t)...)
		for _, e := range sortedEntries(t, openZip(t, openRoot(t, dir), "old.zip")) {
			if !utf8.ValidString(e.Path) {
				t.Errorf("Entries lists %q, not valid utf-8", e.Path)
			}
		}
	})
	t.Run("a_nested_zip_with_a_cp437_name_opens_by_its_decoded_name", func(t *testing.T) {
		dir := t.TempDir()
		testkit.WriteZip(t, filepath.Join(dir, "old.zip"), cp437Outer(t)...)
		inner := openZip(t, openZip(t, openRoot(t, dir), "old.zip"), "Roguelike Pack (15ü).zip")
		want := entriesOf(cp437Inner...)
		want[0].Path = "door_año.png"
		if got := sortedEntries(t, inner); !reflect.DeepEqual(got, want) {
			t.Errorf("Entries =\n%+v\nwant\n%+v", got, want)
		}
		if got, err := fs.ReadFile(inner, "door_año.png"); err != nil || string(got) != "png año" {
			t.Errorf("ReadFile(door_año.png) = %q, %v; want %q", got, err, "png año")
		}
	})
}
