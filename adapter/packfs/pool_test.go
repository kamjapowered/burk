package packfs

import (
	"io/fs"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"burk/domain/port"
	"burk/testkit"
)

// countingOpener is Opener, counting the zips it opens and closes.
type countingOpener struct {
	opens, closes *atomic.Int64
}

func newCountingOpener() countingOpener {
	return countingOpener{opens: &atomic.Int64{}, closes: &atomic.Int64{}}
}

func (o countingOpener) OpenRoot(path string) (port.FS, error) { return Opener{}.OpenRoot(path) }

func (o countingOpener) OpenZip(fsys fs.FS, name string) (port.Zip, error) {
	z, err := Opener{}.OpenZip(fsys, name)
	if err != nil {
		return nil, err
	}
	o.opens.Add(1)
	return countedZip{Zip: z, closes: o.closes}, nil
}

type countedZip struct {
	port.Zip
	closes *atomic.Int64
}

func (z countedZip) Close() error {
	z.closes.Add(1)
	return z.Zip.Close()
}

// readThrough opens the zip name in the root dir through p, as one request
// does, and reads entry out of it.
func readThrough(t *testing.T, p *Pool, dir, name, entry string) string {
	t.Helper()
	root, err := p.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	z, err := p.OpenZip(root, name)
	if err != nil {
		t.Fatalf("open %s: %v", name, err)
	}
	defer z.Close()
	data, err := fs.ReadFile(z, entry)
	if err != nil {
		t.Fatalf("read %s: %v", entry, err)
	}
	return string(data)
}

// writePack writes dir/pack.zip holding a.txt with data, stamped at mtime.
func writePack(t *testing.T, dir, data string, mtime time.Time) {
	t.Helper()
	path := filepath.Join(dir, "pack.zip")
	testkit.WriteZip(t, path, testkit.File{Path: "a.txt", Data: []byte(data)})
	if err := os.Chtimes(path, mtime, mtime); err != nil {
		t.Fatal(err)
	}
}

// TestPool is serve's zips: each zip on disk opened once and kept across
// requests, opened again when its stamp changes, dropped when it is gone.
func TestPool(t *testing.T) {
	stamp := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	t.Run("a_second_request_to_the_same_zip_does_not_reopen_it", func(t *testing.T) {
		dir := t.TempDir()
		writePack(t, dir, "one", stamp)
		o := newCountingOpener()
		p := NewPool(o)
		defer p.Close()
		for range 3 {
			if got := readThrough(t, p, dir, "pack.zip", "a.txt"); got != "one" {
				t.Fatalf("read %q, want one", got)
			}
		}
		if n := o.opens.Load(); n != 1 {
			t.Errorf("three requests opened the zip %d times, want once", n)
		}
		if n := o.closes.Load(); n != 0 {
			t.Errorf("the kept zip was closed %d times between requests", n)
		}
	})

	t.Run("a_zip_changed_on_disk_is_reopened_after_the_refresh", func(t *testing.T) {
		dir := t.TempDir()
		writePack(t, dir, "one", stamp)
		o := newCountingOpener()
		p := NewPool(o)
		defer p.Close()
		readThrough(t, p, dir, "pack.zip", "a.txt")
		writePack(t, dir, "two, longer", stamp.Add(time.Hour))
		if got := readThrough(t, p, dir, "pack.zip", "a.txt"); got != "two, longer" {
			t.Errorf("after the change read %q, want the new zip's", got)
		}
		if o.opens.Load() != 2 || o.closes.Load() != 1 {
			t.Errorf("opens %d, closes %d: want the old zip closed and the new one opened", o.opens.Load(), o.closes.Load())
		}
	})

	t.Run("a_zip_in_use_when_it_changes_closes_with_its_last_handle", func(t *testing.T) {
		dir := t.TempDir()
		writePack(t, dir, "one", stamp)
		o := newCountingOpener()
		p := NewPool(o)
		defer p.Close()
		root, err := p.OpenRoot(dir)
		if err != nil {
			t.Fatal(err)
		}
		held, err := p.OpenZip(root, "pack.zip")
		if err != nil {
			t.Fatal(err)
		}
		writePack(t, dir, "two, longer", stamp.Add(time.Hour))
		readThrough(t, p, dir, "pack.zip", "a.txt")
		if n := o.closes.Load(); n != 0 {
			t.Errorf("the old zip closed under its open handle")
		}
		held.Close()
		if n := o.closes.Load(); n != 1 {
			t.Errorf("closes %d after the last handle, want 1", n)
		}
	})

	t.Run("a_zip_that_is_gone_is_dropped", func(t *testing.T) {
		dir := t.TempDir()
		writePack(t, dir, "one", stamp)
		o := newCountingOpener()
		p := NewPool(o)
		defer p.Close()
		readThrough(t, p, dir, "pack.zip", "a.txt")
		if err := os.Remove(filepath.Join(dir, "pack.zip")); err != nil {
			t.Fatal(err)
		}
		root, err := p.OpenRoot(dir)
		if err != nil {
			t.Fatal(err)
		}
		if n := o.closes.Load(); n != 1 {
			t.Errorf("the gone zip closed %d times on the next root open, want once", n)
		}
		if _, err := p.OpenZip(root, "pack.zip"); err == nil {
			t.Errorf("a gone zip opened")
		}
		if n := len(p.zips); n != 0 {
			t.Errorf("the pool keeps %d zips, want none", n)
		}
	})

	t.Run("a_nested_zip_is_not_kept", func(t *testing.T) {
		dir := t.TempDir()
		inner := testkit.ZipBytes(t, testkit.File{Path: "b.txt", Data: []byte("nested")})
		testkit.WriteZip(t, filepath.Join(dir, "pack.zip"), testkit.File{Path: "inner.zip", Data: inner})
		o := newCountingOpener()
		p := NewPool(o)
		defer p.Close()
		for range 2 {
			root, _ := p.OpenRoot(dir)
			z, err := p.OpenZip(root, "pack.zip")
			if err != nil {
				t.Fatal(err)
			}
			n, err := p.OpenZip(z, "inner.zip")
			if err != nil {
				t.Fatal(err)
			}
			if data, err := fs.ReadFile(n, "b.txt"); err != nil || string(data) != "nested" {
				t.Errorf("nested read %q, %v", data, err)
			}
			n.Close()
			z.Close()
		}
		if n := o.opens.Load(); n != 3 {
			t.Errorf("opens %d, want 3: the outer once, the nested each time", n)
		}
	})

	t.Run("close_closes_every_kept_zip", func(t *testing.T) {
		dir := t.TempDir()
		writePack(t, dir, "one", stamp)
		o := newCountingOpener()
		p := NewPool(o)
		readThrough(t, p, dir, "pack.zip", "a.txt")
		if err := p.Close(); err != nil {
			t.Fatal(err)
		}
		if n := o.closes.Load(); n != 1 {
			t.Errorf("closes %d after Close, want 1", n)
		}
	})
}
