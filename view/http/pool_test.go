package http_test

import (
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"

	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// zipCounter is packfs.Opener, counting the zips it opens and closes.
type zipCounter struct {
	packfs.Opener
	opens, closes *atomic.Int64
}

func (o zipCounter) OpenZip(fsys fs.FS, name string) (port.Zip, error) {
	z, err := o.Opener.OpenZip(fsys, name)
	if err != nil {
		return nil, err
	}
	o.opens.Add(1)
	return closeCounted{Zip: z, closes: o.closes}, nil
}

type closeCounted struct {
	port.Zip
	closes *atomic.Int64
}

func (z closeCounted) Close() error {
	z.closes.Add(1)
	return z.Zip.Close()
}

// TestServeZipPool: burk serve reads its zips through the pool: a zip is
// opened once across requests, opened again after the refresh sees it
// changed, and dropped once it is gone.
func TestServeZipPool(t *testing.T) {
	root := filepath.Join(t.TempDir(), "assets")
	zipPath := filepath.Join(root, "pack.zip")
	write := func(data string, mtime time.Time) {
		testkit.WriteZip(t, zipPath, testkit.File{Path: "notes/a.txt", Data: []byte(data)})
		if err := os.Chtimes(zipPath, mtime, mtime); err != nil {
			t.Fatal(err)
		}
	}
	stamp := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	write("one", stamp)

	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	o := zipCounter{opens: &atomic.Int64{}, closes: &atomic.Int64{}}
	pool := packfs.NewPool(o)
	defer pool.Close()
	x := service.NewIndex(pool, st).WithProber(probe.Prober{})
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	static := fstest.MapFS{"index.html": {Data: []byte(indexMarker)}, "app.js": {Data: []byte(appMarker)}, "style.css": {Data: []byte(styleMarker)}}
	h := httpview.NewHandler(x, roots, static)
	raw := "/raw/" + idOf("assets/pack.zip", "notes/a.txt")

	t.Run("a_second_request_to_the_same_zip_does_not_reopen_it", func(t *testing.T) {
		before := o.opens.Load()
		for range 3 {
			if w := get(t, h, raw); w.Code != http.StatusOK || w.Body.String() != "one" {
				t.Fatalf("GET /raw: %d %q, want 200 one", w.Code, w.Body)
			}
		}
		if n := o.opens.Load() - before; n > 0 {
			t.Errorf("three requests opened the zip %d more times, want none: the refresh's open is kept", n)
		}
	})

	t.Run("a_zip_changed_on_disk_is_reopened_after_the_refresh", func(t *testing.T) {
		write("two, longer", stamp.Add(time.Hour))
		if w := get(t, h, "/api/search?q=a"); w.Code != http.StatusOK {
			t.Fatalf("the refresh: %d %s", w.Code, w.Body)
		}
		w := get(t, h, raw)
		if w.Code != http.StatusOK || w.Body.String() != "two, longer" {
			t.Errorf("GET /raw after the change: %d %q, want the new zip's bytes", w.Code, w.Body)
		}
		if o.closes.Load() != 1 {
			t.Errorf("closes %d, want the old zip closed once", o.closes.Load())
		}
	})

	t.Run("a_zip_that_is_gone_is_dropped", func(t *testing.T) {
		if err := os.Remove(zipPath); err != nil {
			t.Fatal(err)
		}
		get(t, h, "/api/search?q=a")
		if w := get(t, h, raw); w.Code != http.StatusNotFound {
			t.Errorf("GET /raw of a gone zip's entry: %d, want 404", w.Code)
		}
		if o.closes.Load() != o.opens.Load() {
			t.Errorf("opens %d, closes %d: the gone zip is still open", o.opens.Load(), o.closes.Load())
		}
	})
}
