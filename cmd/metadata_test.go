package cmd

import (
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"burk/domain/model"
	"burk/testkit"
)

// writeMediaRoot builds <home>/assets, holding images the probe reads and
// three it cannot, next to files it never probes:
//
//	assets                          loose   logo.svg (48×24), broken.png (text), notes.txt
//	assets/kevin-macleod            folder  cover.jpg (40×30), half.png (cut short)
//	assets/kenney.zip               zip     tile.png (16×8), anim.gif (12×10, stored),
//	                                        corrupt.png (cannot be inflated), font.ttf
//	assets/kenney.zip!/inner.zip    zip     icon.png (7×5)
//
// it returns the root.
func writeMediaRoot(t *testing.T, home string) string {
	t.Helper()
	root := filepath.Join(home, "assets")
	testkit.WriteFiles(t, root,
		testkit.File{Path: "logo.svg", Data: testkit.SVG(`viewBox="0 0 48 24"`)},
		testkit.File{Path: "broken.png", Data: []byte("foo png")},
		testkit.File{Path: "notes.txt", Data: []byte("not probed")},
	)
	testkit.WriteFiles(t, filepath.Join(root, "kevin-macleod"),
		testkit.File{Path: "cover.jpg", Data: testkit.JPEG(t, 40, 30)},
		testkit.File{Path: "half.png", Data: testkit.PNG(t, 64, 64)[:20]},
	)
	inner := testkit.ZipBytes(t, testkit.File{Path: "icon.png", Data: testkit.PNG(t, 7, 5)})
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"),
		testkit.File{Path: "Sprites/tile.png", Data: testkit.PNG(t, 16, 8)},
		testkit.File{Path: "Sprites/anim.gif", Data: testkit.GIF(t, 12, 10), Stored: true},
		testkit.File{Path: "Sprites/corrupt.png", Data: testkit.PNG(t, 9, 9), Corrupt: true},
		testkit.File{Path: "Fonts/font.ttf", Data: []byte("ttf, not probed")},
		testkit.File{Path: "inner.zip", Data: inner},
	)
	return root
}

func TestMetadata(t *testing.T) {
	t.Run("image_width_and_height_are_indexed_from_loose_files_folders_zips_and_nested_zips", func(t *testing.T) {
		home := isolate(t)
		root := writeMediaRoot(t, home)
		if out, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v\n%s", err, out)
		}
		for _, c := range []struct {
			pack, path string
			want       model.Meta
		}{
			{"assets", "logo.svg", model.Meta{Width: 48, Height: 24}},
			{"assets/kevin-macleod", "cover.jpg", model.Meta{Width: 40, Height: 30}},
			{"assets/kenney.zip", "Sprites/tile.png", model.Meta{Width: 16, Height: 8}},
			{"assets/kenney.zip", "Sprites/anim.gif", model.Meta{Width: 12, Height: 10}},
			{"assets/kenney.zip!/inner.zip", "icon.png", model.Meta{Width: 7, Height: 5}},
		} {
			if got := assetAt(t, home, c.pack, c.path).Meta; !reflect.DeepEqual(got, c.want) {
				t.Errorf("%s!/%s has %+v, want %+v", c.pack, c.path, got, c.want)
			}
		}
	})
	t.Run("a_file_probe_cannot_read_keeps_its_row_without_metadata", func(t *testing.T) {
		home := isolate(t)
		root := writeMediaRoot(t, home)
		if out, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index failed on files the probe cannot read: %v\n%s", err, out)
		}
		for _, c := range []struct{ pack, path string }{
			{"assets", "broken.png"},
			{"assets/kevin-macleod", "half.png"},
			{"assets/kenney.zip", "Sprites/corrupt.png"},
			{"assets", "notes.txt"},
			{"assets/kenney.zip", "Fonts/font.ttf"},
		} {
			a := assetAt(t, home, c.pack, c.path)
			if !reflect.DeepEqual(a.Meta, model.Meta{}) {
				t.Errorf("%s!/%s has %+v, want no metadata", c.pack, c.path, a.Meta)
			}
		}
		// a sibling the probe can read still gets its size: one bad file
		// does not cost its pack its metadata.
		if got := assetAt(t, home, "assets/kenney.zip", "Sprites/tile.png").Meta; !reflect.DeepEqual(got, model.Meta{Width: 16, Height: 8}) {
			t.Errorf("tile.png, next to corrupt.png, has %+v, want 16×8", got)
		}
	})
	t.Run("a_file_probe_cannot_read_is_counted_on_stderr", func(t *testing.T) {
		home := isolate(t)
		root := writeMediaRoot(t, home)
		out, stderr, err := runBoth(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("burk index: %v\n%s", err, out)
		}
		// broken.png, half.png and corrupt.png: notes.txt and font.ttf are
		// never probed, so never counted.
		want := "kept 3 files without metadata: the probe could not read them"
		if !strings.Contains(stderr, want) {
			t.Errorf("burk index said %q on stderr, want %q", stderr, want)
		}
		if got := lines(out); len(got) != 1 || summary.FindStringSubmatch(got[0]) == nil {
			t.Errorf("burk index printed %q on stdout, want only its counts: the count goes to stderr", got)
		}
	})
	t.Run("an_svg_with_neither_width_height_nor_a_viewbox_keeps_its_row_with_no_size_and_is_not_counted_as_unreadable", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		testkit.WriteFiles(t, root,
			testkit.File{Path: "nosize.svg", Data: testkit.SVG(`id="logo"`)},
			testkit.File{Path: "logo.svg", Data: testkit.SVG(`viewBox="0 0 48 24"`)},
		)
		out, stderr, err := runBoth(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("burk index: %v\n%s", err, out)
		}
		if got := assetAt(t, home, "assets", "nosize.svg").Meta; !reflect.DeepEqual(got, model.Meta{}) {
			t.Errorf("nosize.svg has %+v, want no size", got)
		}
		if stderr != "" {
			t.Errorf("burk index said %q on stderr, want nothing: an svg without a size is not unreadable", stderr)
		}
	})
	t.Run("a_malformed_svg_still_is_counted_as_unreadable", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		testkit.WriteFiles(t, root,
			testkit.File{Path: "nosize.svg", Data: testkit.SVG(`id="logo"`)},
			testkit.File{Path: "text.svg", Data: []byte("this is not svg")},
			testkit.File{Path: "page.svg", Data: []byte(`<?xml version="1.0"?><html><body/></html>`)},
		)
		out, stderr, err := runBoth(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("burk index: %v\n%s", err, out)
		}
		// text.svg is not xml and page.svg has no svg root: nosize.svg is
		// readable, so it is not among them.
		if want := "kept 2 files without metadata: the probe could not read them"; !strings.Contains(stderr, want) {
			t.Errorf("burk index said %q on stderr, want %q", stderr, want)
		}
		for _, p := range []string{"text.svg", "page.svg"} {
			if got := assetAt(t, home, "assets", p).Meta; !reflect.DeepEqual(got, model.Meta{}) {
				t.Errorf("%s has %+v, want its row kept without metadata", p, got)
			}
		}
	})
	t.Run("an_unchanged_refresh_reads_nothing_so_counts_nothing", func(t *testing.T) {
		home := isolate(t)
		root := writeMediaRoot(t, home)
		if out, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v\n%s", err, out)
		}
		_, stderr, err := runBoth(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("burk index: %v", err)
		}
		if stderr != "" {
			t.Errorf("burk index on an unchanged collection said %q on stderr, want nothing", stderr)
		}
		if got := assetAt(t, home, "assets/kenney.zip", "Sprites/tile.png").Meta; !reflect.DeepEqual(got, model.Meta{Width: 16, Height: 8}) {
			t.Errorf("after an unchanged refresh tile.png has %+v, want its 16×8 kept", got)
		}
	})
}
