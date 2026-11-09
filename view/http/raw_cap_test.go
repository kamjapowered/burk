package http_test

import (
	"bytes"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"testing"
	"testing/fstest"

	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// readCounter is packfs's opener, counting every byte read from a root's
// files: those of a loose file and those of a zip on disk alike.
type readCounter struct {
	packfs.Opener
	read *atomic.Int64
}

func (o readCounter) OpenRoot(path string) (port.FS, error) {
	fsys, err := o.Opener.OpenRoot(path)
	if err != nil {
		return nil, err
	}
	return countedFS{FS: fsys, read: o.read}, nil
}

type countedFS struct {
	port.FS
	read *atomic.Int64
}

func (c countedFS) Open(name string) (fs.File, error) {
	f, err := c.FS.Open(name)
	if err != nil {
		return nil, err
	}
	if info, err := f.Stat(); err == nil && info.IsDir() {
		return f, nil // a folder is listed, not read
	}
	return countedFile{File: f, read: c.read}, nil
}

// countedFile is a root's file that counts what is read of it; it seeks
// and reads at an offset when the file does.
type countedFile struct {
	fs.File
	read *atomic.Int64
}

func (f countedFile) Read(p []byte) (int, error) {
	n, err := f.File.Read(p)
	f.read.Add(int64(n))
	return n, err
}

func (f countedFile) ReadAt(p []byte, off int64) (int, error) {
	ra, ok := f.File.(io.ReaderAt)
	if !ok {
		return 0, errors.New("no ReadAt")
	}
	n, err := ra.ReadAt(p, off)
	f.read.Add(int64(n))
	return n, err
}

func (f countedFile) Seek(off int64, whence int) (int64, error) {
	s, ok := f.File.(io.Seeker)
	if !ok {
		return 0, errors.New("no Seek")
	}
	return s.Seek(off, whence)
}

// TestRawOverTheCap is /raw for an entry larger than the lru's budget: never
// read whole into memory. a loose file and a stored zip entry seek in place,
// so a range reads only its bytes; a deflated entry cannot seek, so it is
// streamed whole once, with no ranges.
func TestRawOverTheCap(t *testing.T) {
	const capBytes = 1 << 10
	big := testkit.WAV(8000, 1, 16, 200_000) // 400 KB, far over the cap
	root := filepath.Join(t.TempDir(), "assets")
	testkit.WriteZip(t, filepath.Join(root, "big.zip"),
		testkit.File{Path: "stored.wav", Data: big, Stored: true},
		testkit.File{Path: "deflated.wav", Data: big},
	)
	testkit.WriteFiles(t, filepath.Join(root, "sounds"), testkit.File{Path: "loose.wav", Data: big})
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	read := &atomic.Int64{}
	x := service.NewIndex(readCounter{read: read}, st).WithProber(probe.Prober{}).WithCache(packfs.NewLRU(capBytes))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	h := httpview.NewHandler(x, roots, fstest.MapFS{"index.html": {Data: []byte(indexMarker)}})

	for _, c := range []struct{ name, key, path string }{
		{"a_loose_file_is_served_by_range_without_reading_it_whole", "assets/sounds", "loose.wav"},
		{"a_stored_zip_entry_is_served_by_range_without_reading_it_whole", "assets/big.zip", "stored.wav"},
	} {
		t.Run(c.name, func(t *testing.T) {
			for range 3 { // each seek reads only its range again
				read.Store(0)
				w := get(t, h, "/raw/"+idOf(c.key, c.path), "Range", "bytes=300000-300099")
				if w.Code != http.StatusPartialContent || !bytes.Equal(w.Body.Bytes(), big[300000:300100]) {
					t.Fatalf("status %d, %d bytes, want 206 and bytes 300000-300099", w.Code, w.Body.Len())
				}
				if n := read.Load(); n > int64(len(big))/8 {
					t.Errorf("a 100-byte range read %d bytes of a %d-byte file: it was read whole", n, len(big))
				}
			}
			w := get(t, h, "/raw/"+idOf(c.key, c.path))
			if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), big) || w.Header().Get("Accept-Ranges") != "bytes" {
				t.Errorf("whole: status %d, %d bytes, Accept-Ranges %q, want 200, all %d, bytes", w.Code, w.Body.Len(), w.Header().Get("Accept-Ranges"), len(big))
			}
		})
	}

	t.Run("a_deflated_entry_is_streamed_whole_with_no_ranges", func(t *testing.T) {
		w := get(t, h, "/raw/"+idOf("assets/big.zip", "deflated.wav"), "Range", "bytes=300000-300099")
		if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), big) {
			t.Fatalf("status %d, %d bytes, want 200 and all %d: it cannot seek", w.Code, w.Body.Len(), len(big))
		}
		if got := w.Header().Get("Accept-Ranges"); got != "none" {
			t.Errorf("Accept-Ranges %q, want none", got)
		}
		if got, want := w.Header().Get("Content-Length"), strconv.Itoa(len(big)); got != want {
			t.Errorf("Content-Length %q, want %s", got, want)
		}
		if mediaType(w) != "audio/wav" || w.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("Content-Type %q, CSP %q, want audio/wav and the sandbox", w.Header().Get("Content-Type"), w.Header().Get("Content-Security-Policy"))
		}
	})
}
