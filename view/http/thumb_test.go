package http_test

import (
	"bytes"
	"fmt"
	"hash/crc32"
	"image/png"
	"net/http"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"testing/fstest"

	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/adapter/thumb"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// the packs of writeThumbRoot, by key.
const (
	thumbZipKey    = "assets/kenney.zip"
	thumbNestedKey = "assets/kenney.zip!/Nested/extra.zip"
	thumbFolderKey = "assets/photos"
)

// writeThumbRoot builds <dir>/assets and returns it, with each file's bytes
// by locator:
//
//	assets/kenney.zip   Sprites/small.png (16×16), Sprites/edge.png (256×100, stored),
//	                    Sprites/big.png (512×384), Sprites/broken.png (no image),
//	                    Sprites/corrupt.png (a 512×512 header, broken data),
//	                    Vector/huge.svg (4096×4096), Audio/door.ogg, Fonts/blocky.ttf
//	assets/kenney.zip!/Nested/extra.zip   wide.gif (1000×10)
//	assets/photos       folder: tall.jpg (300×600), tiny.jpg (32×32)
func writeThumbRoot(t *testing.T, dir string) (string, map[string][]byte) {
	t.Helper()
	root := filepath.Join(dir, "assets")
	big := testkit.PNG(t, 512, 512)
	kenney := []testkit.File{
		{Path: "Sprites/small.png", Data: testkit.PNG(t, 16, 16)},
		{Path: "Sprites/edge.png", Data: testkit.PNG(t, 256, 100), Stored: true},
		{Path: "Sprites/big.png", Data: testkit.PNG(t, 512, 384)},
		{Path: "Sprites/broken.png", Data: []byte("not an image at all, only words")},
		{Path: "Sprites/corrupt.png", Data: append(append([]byte{}, big[:64]...), bytes.Repeat([]byte{0xa5}, 4096)...)},
		{Path: "Vector/huge.svg", Data: testkit.SVG(`width="4096" height="4096"`)},
		{Path: "Audio/door.ogg", Data: testkit.OggVorbis(44100, 1, 22050)},
		{Path: "Fonts/blocky.ttf", Data: []byte("\x00\x01\x00\x00not a real font")},
	}
	files := map[string][]byte{}
	for _, f := range kenney {
		files[thumbZipKey+"!/"+f.Path] = f.Data
	}
	wide := testkit.GIF(t, 1000, 10)
	files[thumbNestedKey+"!/wide.gif"] = wide
	nested := testkit.ZipBytes(t, testkit.File{Path: "wide.gif", Data: wide})
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"),
		append(kenney, testkit.File{Path: "Nested/extra.zip", Data: nested})...)
	photos := []testkit.File{
		{Path: "tall.jpg", Data: testkit.JPEG(t, 300, 600)},
		{Path: "tiny.jpg", Data: testkit.JPEG(t, 32, 32)},
	}
	testkit.WriteFiles(t, filepath.Join(root, "photos"), photos...)
	for _, f := range photos {
		files[thumbFolderKey+"!/"+f.Path] = f.Data
	}
	return root, files
}

// thumbServer is a handler over root's packs, its thumb cache in thumbs,
// with a raw cache of its own, as a fresh burk serve has, and how many
// times it opened a pack since it was built.
func thumbServer(t *testing.T, root, thumbs string) (http.Handler, *atomic.Int64) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatalf("open the index: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	opens := &atomic.Int64{}
	x := service.NewIndex(countingOpener{opens: opens}, st).
		WithProber(probe.Prober{}).
		WithCache(packfs.NewLRU(1 << 20)).
		WithThumbs(thumb.New(thumbs))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatalf("index the fixture: %v", err)
	}
	static := fstest.MapFS{
		"index.html": {Data: []byte(indexMarker)},
		"app.js":     {Data: []byte(appMarker)},
		"style.css":  {Data: []byte(styleMarker)},
	}
	opens.Store(0)
	return httpview.NewHandler(x, roots, static), opens
}

// thumbFiles lists the names in the thumb cache; none when it does not
// exist yet.
func thumbFiles(t *testing.T, dir string) []string {
	t.Helper()
	des, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, d := range des {
		names = append(names, d.Name())
	}
	return names
}

// thumbKey is the name the thumb cache keeps data's thumbnail under:
// <crc32>-<size>.png.
func thumbKey(data []byte) string {
	return fmt.Sprintf("%08x-%d.png", crc32.ChecksumIEEE(data), len(data))
}

// TestThumbServedRaw: /thumb of an image whose sides are both within 256 px,
// or of an svg (vector), is the image as /raw serves it: the same bytes and
// headers, sandboxed, ranges included. nothing is written to the thumb cache.
func TestThumbServedRaw(t *testing.T) {
	root, files := writeThumbRoot(t, t.TempDir())
	thumbs := filepath.Join(t.TempDir(), "thumbs")
	h, _ := thumbServer(t, root, thumbs)
	cases := []struct{ name, key, path string }{
		{"a_16x16_png", thumbZipKey, "Sprites/small.png"},
		{"a_stored_png_256_across", thumbZipKey, "Sprites/edge.png"},
		{"a_folder_packs_small_jpg", thumbFolderKey, "tiny.jpg"},
		{"an_svg_is_itself_at_any_size", thumbZipKey, "Vector/huge.svg"},
	}
	headers := []string{"Content-Type", "Content-Length", "Accept-Ranges", "Content-Security-Policy", "X-Content-Type-Options"}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			id := idOf(c.key, c.path)
			raw := get(t, h, "/raw/"+id)
			w := get(t, h, "/thumb/"+id)
			if w.Code != http.StatusOK {
				t.Fatalf("GET /thumb: status %d, want 200: %s", w.Code, w.Body)
			}
			if !bytes.Equal(w.Body.Bytes(), files[c.key+"!/"+c.path]) {
				t.Errorf("GET /thumb: %d bytes, not the file's own %d", w.Body.Len(), len(files[c.key+"!/"+c.path]))
			}
			for _, k := range headers {
				if got, want := w.Header().Get(k), raw.Header().Get(k); got != want {
					t.Errorf("%s %q, want /raw's %q", k, got, want)
				}
			}
			r := get(t, h, "/thumb/"+id, "Range", "bytes=0-3")
			if r.Code != http.StatusPartialContent || !bytes.Equal(r.Body.Bytes(), files[c.key+"!/"+c.path][:4]) {
				t.Errorf("Range bytes=0-3: status %d, %q, want 206 and the first 4 bytes", r.Code, r.Body.Bytes())
			}
		})
	}
	if names := thumbFiles(t, thumbs); len(names) != 0 {
		t.Errorf("the thumb cache holds %q: an image served as it is needs no thumbnail", names)
	}
}

// TestThumbScaled: /thumb of a larger image is a png scaled to fit 256 px,
// its aspect kept, written to the thumb cache as <crc32>-<size>.png and
// served sandboxed like /raw.
func TestThumbScaled(t *testing.T) {
	root, files := writeThumbRoot(t, t.TempDir())
	thumbs := filepath.Join(t.TempDir(), "thumbs")
	h, _ := thumbServer(t, root, thumbs)
	cases := []struct {
		name, key, path string
		w, hgt          int
	}{
		{"a_512x384_png_in_a_zip", thumbZipKey, "Sprites/big.png", 256, 192},
		{"a_300x600_jpg_in_a_folder", thumbFolderKey, "tall.jpg", 128, 256},
		{"a_1000x10_gif_in_a_nested_zip", thumbNestedKey, "wide.gif", 256, 3},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := get(t, h, "/thumb/"+idOf(c.key, c.path))
			if w.Code != http.StatusOK {
				t.Fatalf("status %d, want 200: %s", w.Code, w.Body)
			}
			if mt := mediaType(w); mt != "image/png" {
				t.Errorf("Content-Type %q, want image/png", w.Header().Get("Content-Type"))
			}
			if csp := w.Header().Get("Content-Security-Policy"); csp != "sandbox; default-src 'none'" {
				t.Errorf("Content-Security-Policy %q, want /raw's sandbox", csp)
			}
			img, err := png.Decode(bytes.NewReader(w.Body.Bytes()))
			if err != nil {
				t.Fatalf("the body is no png: %v", err)
			}
			if b := img.Bounds(); b.Dx() != c.w || b.Dy() != c.hgt {
				t.Errorf("thumbnail %d×%d, want %d×%d", b.Dx(), b.Dy(), c.w, c.hgt)
			}
			kept, err := os.ReadFile(filepath.Join(thumbs, thumbKey(files[c.key+"!/"+c.path])))
			if err != nil {
				t.Fatalf("the thumb cache has no %s: %v (it holds %q)", thumbKey(files[c.key+"!/"+c.path]), err, thumbFiles(t, thumbs))
			}
			if !bytes.Equal(kept, w.Body.Bytes()) {
				t.Errorf("the kept thumbnail is not what was served")
			}
		})
	}
}

// TestThumbCached: a cached thumbnail is served from the thumb cache,
// without decoding the source again: a fresh server over the same thumb
// cache, its raw cache empty, never opens the pack for it.
func TestThumbCached(t *testing.T) {
	root, files := writeThumbRoot(t, t.TempDir())
	thumbs := filepath.Join(t.TempDir(), "thumbs")
	big := "/thumb/" + idOf(thumbZipKey, "Sprites/big.png")

	t.Run("a_cached_thumbnail_is_served_without_decoding_the_source_again", func(t *testing.T) {
		first, opens := thumbServer(t, root, thumbs)
		w := get(t, first, big)
		if w.Code != http.StatusOK {
			t.Fatalf("first GET: status %d, want 200: %s", w.Code, w.Body)
		}
		if opens.Load() == 0 {
			t.Fatalf("the first GET opened no pack: it cannot have decoded the source")
		}
		again, opens := thumbServer(t, root, thumbs)
		w2 := get(t, again, big)
		if w2.Code != http.StatusOK || !bytes.Equal(w2.Body.Bytes(), w.Body.Bytes()) {
			t.Errorf("after a restart: status %d, %d bytes, want 200 and the first's %d", w2.Code, w2.Body.Len(), w.Body.Len())
		}
		if n := opens.Load(); n != 0 {
			t.Errorf("after a restart the thumbnail opened %d packs, want none: it was decoded again", n)
		}
	})

	t.Run("the_thumbnail_is_served_from_the_thumb_cache_afterwards", func(t *testing.T) {
		h, _ := thumbServer(t, root, thumbs)
		if w := get(t, h, big); w.Code != http.StatusOK {
			t.Fatalf("status %d, want 200", w.Code)
		}
		other := testkit.PNG(t, 3, 3)
		if err := os.WriteFile(filepath.Join(thumbs, thumbKey(files[thumbZipKey+"!/Sprites/big.png"])), other, 0o644); err != nil {
			t.Fatal(err)
		}
		if w := get(t, h, big); !bytes.Equal(w.Body.Bytes(), other) {
			t.Errorf("served %d bytes, not the %d the thumb cache holds now", w.Body.Len(), len(other))
		}
	})
}

// TestThumbNone: what has no thumbnail is a 404 json error, so a tile draws
// its own face, and nothing is left in the thumb cache.
func TestThumbNone(t *testing.T) {
	root, _ := writeThumbRoot(t, t.TempDir())
	thumbs := filepath.Join(t.TempDir(), "thumbs")
	h, _ := thumbServer(t, root, thumbs)
	cases := []struct{ name, key, path string }{
		{"an_ogg", thumbZipKey, "Audio/door.ogg"},
		{"a_font", thumbZipKey, "Fonts/blocky.ttf"},
		{"a_png_that_is_no_image", thumbZipKey, "Sprites/broken.png"},
		{"a_png_whose_data_is_broken", thumbZipKey, "Sprites/corrupt.png"},
	}
	for _, c := range cases {
		t.Run(c.name+"_is_a_404", func(t *testing.T) {
			wantJSONError(t, get(t, h, "/thumb/"+idOf(c.key, c.path)), http.StatusNotFound)
		})
	}
	if names := thumbFiles(t, thumbs); len(names) != 0 {
		t.Errorf("the thumb cache holds %q after the failures, want nothing", names)
	}

	t.Run("an_unknown_id_is_a_404_json_error", func(t *testing.T) {
		wantJSONError(t, get(t, h, "/thumb/zzzzzzzzzz"), http.StatusNotFound)
	})

	t.Run("thumb_without_an_id_is_a_404", func(t *testing.T) {
		if w := get(t, h, "/thumb/"); w.Code != http.StatusNotFound {
			t.Errorf("GET /thumb/: status %d, want 404", w.Code)
		}
	})

	t.Run("thumb_is_get_only", func(t *testing.T) {
		w := do(t, h, http.MethodPost, "/thumb/"+idOf(thumbZipKey, "Sprites/big.png"), "Content-Type", "application/json")
		if w.Code != http.StatusMethodNotAllowed {
			t.Errorf("POST /thumb as json: status %d, want 405", w.Code)
		}
	})
}
