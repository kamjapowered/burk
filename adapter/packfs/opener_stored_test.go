package packfs

import (
	"bytes"
	"io"
	"io/fs"
	"path/filepath"
	"testing"

	"burk/domain/port"
	"burk/testkit"
)

// TestStoredEntrySeeks is how /raw serves a large stored entry without
// reading it whole: it opens as an io.ReadSeeker over the zip's bytes, in a
// zip on disk and in a zip nested in it. a deflated entry does not seek.
func TestStoredEntrySeeks(t *testing.T) {
	data := bytes.Repeat([]byte("0123456789abcdef"), 4096) // 64 KiB
	inner := testkit.ZipBytes(t, testkit.File{Path: "inner.bin", Data: data, Stored: true})
	dir := t.TempDir()
	testkit.WriteZip(t, filepath.Join(dir, "pack.zip"),
		testkit.File{Path: "Audio/stored.bin", Data: data, Stored: true},
		testkit.File{Path: "Audio/deflated.bin", Data: data},
		testkit.File{Path: "Nested/inner.zip", Data: inner, Stored: true},
	)
	root, err := Opener{}.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	z, err := Opener{}.OpenZip(root, "pack.zip")
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	nested, err := Opener{}.OpenZip(z, "Nested/inner.zip")
	if err != nil {
		t.Fatal(err)
	}
	defer nested.Close()

	for _, c := range []struct {
		name string
		zip  port.Zip
		path string
	}{
		{"a_stored_entry", z, "Audio/stored.bin"},
		{"a_nested_zips_stored_entry", nested, "inner.bin"},
	} {
		t.Run(c.name, func(t *testing.T) {
			f, err := c.zip.Open(c.path)
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			rs, ok := f.(io.ReadSeeker)
			if !ok {
				t.Fatalf("Open(%s) is a %T, want an io.ReadSeeker", c.path, f)
			}
			if _, err := rs.Seek(40000, io.SeekStart); err != nil {
				t.Fatal(err)
			}
			got := make([]byte, 100)
			if _, err := io.ReadFull(rs, got); err != nil || !bytes.Equal(got, data[40000:40100]) {
				t.Errorf("bytes 40000-40099: %q, %v, want the entry's", got, err)
			}
			if end, err := rs.Seek(0, io.SeekEnd); err != nil || end != int64(len(data)) {
				t.Errorf("Seek to the end: %d, %v, want %d", end, err, len(data))
			}
			if info, err := f.Stat(); err != nil || info.Size() != int64(len(data)) {
				t.Errorf("Stat: %v, %v, want %d bytes", info, err, len(data))
			}
		})
	}

	t.Run("a_deflated_entry_reads_whole_and_does_not_seek", func(t *testing.T) {
		f, err := z.Open("Audio/deflated.bin")
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		if _, ok := f.(io.Seeker); ok {
			t.Errorf("a deflated entry opened as a seeker")
		}
		if got, err := io.ReadAll(f); err != nil || !bytes.Equal(got, data) {
			t.Errorf("ReadAll: %d bytes, %v, want the entry's %d", len(got), err, len(data))
		}
	})

	t.Run("a_stored_entry_reads_whole_as_before", func(t *testing.T) {
		got, err := fs.ReadFile(z, "Audio/stored.bin")
		if err != nil || !bytes.Equal(got, data) {
			t.Errorf("read: %d bytes, %v, want %d", len(got), err, len(data))
		}
	})
}
