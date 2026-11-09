// Package testkit builds synthetic packs for tests: zips and folders written
// by code, never a file from a real pack. Only tests import it.
package testkit

import (
	"archive/zip"
	"bytes"
	"hash/crc32"
	"os"
	"path"
	"path/filepath"
	"strings"
	"testing"
)

// File is one file of a synthetic pack: a slash-separated path and its bytes.
// a zip entry is deflated unless Stored is set. a Corrupt entry's table of
// contents describes Data, but its compressed bytes are garbage: it can be
// listed, never read. a path ending in / is a folder entry, with no data.
// a NonUTF8 entry is written without the utf-8 flag and its Path's bytes as
// they are: an old zip's cp437 name.
type File struct {
	Path    string
	Data    []byte
	Stored  bool
	Corrupt bool
	NonUTF8 bool
}

// Placeholder returns a file at path holding only the magic bytes of its
// format (.rar, .7z, .unitypackage): enough to look like one, nothing inside.
func Placeholder(p string) File {
	magic := map[string]string{
		".rar":          "Rar!\x1a\x07\x01\x00",
		".7z":           "7z\xbc\xaf\x27\x1c",
		".unitypackage": "\x1f\x8b\x08\x00",
	}
	return File{Path: p, Data: []byte(magic[strings.ToLower(path.Ext(p))] + "placeholder")}
}

// ZipBytes returns a zip holding files, in order, with no directory entries.
func ZipBytes(t testing.TB, files ...File) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for _, f := range files {
		if f.Corrupt {
			writeCorrupt(t, w, f)
			continue
		}
		method := zip.Deflate
		if f.Stored {
			method = zip.Store
		}
		e, err := w.CreateHeader(&zip.FileHeader{Name: f.Path, Method: method, NonUTF8: f.NonUTF8})
		if err != nil {
			t.Fatalf("testkit: zip entry %s: %v", f.Path, err)
		}
		if _, err := e.Write(f.Data); err != nil {
			t.Fatalf("testkit: zip entry %s: %v", f.Path, err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatalf("testkit: close zip: %v", err)
	}
	return buf.Bytes()
}

// writeCorrupt writes f as a deflated entry whose header holds f.Data's size
// and crc32 but whose compressed bytes are not deflate.
func writeCorrupt(t testing.TB, w *zip.Writer, f File) {
	t.Helper()
	garbage := bytes.Repeat([]byte{0xff}, 16)
	e, err := w.CreateRaw(&zip.FileHeader{
		Name:               f.Path,
		Method:             zip.Deflate,
		CRC32:              crc32.ChecksumIEEE(f.Data),
		CompressedSize64:   uint64(len(garbage)),
		UncompressedSize64: uint64(len(f.Data)),
	})
	if err != nil {
		t.Fatalf("testkit: zip entry %s: %v", f.Path, err)
	}
	if _, err := e.Write(garbage); err != nil {
		t.Fatalf("testkit: zip entry %s: %v", f.Path, err)
	}
}

// WriteZip writes a zip holding files at path, creating its folders, and
// returns its size in bytes.
func WriteZip(t testing.TB, path string, files ...File) int64 {
	t.Helper()
	data := ZipBytes(t, files...)
	write(t, path, data)
	return int64(len(data))
}

// WriteFiles writes files under dir, creating their folders, and returns the
// sum of their sizes.
func WriteFiles(t testing.TB, dir string, files ...File) int64 {
	t.Helper()
	var size int64
	for _, f := range files {
		write(t, filepath.Join(dir, filepath.FromSlash(f.Path)), f.Data)
		size += int64(len(f.Data))
	}
	return size
}

func write(t testing.TB, path string, data []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("testkit: %v", err)
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatalf("testkit: %v", err)
	}
}
