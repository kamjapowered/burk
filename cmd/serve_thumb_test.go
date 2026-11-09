package cmd

import (
	"bytes"
	"fmt"
	"hash/crc32"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"burk/testkit"
)

// TestServeThumbs runs the binary: burk serve answers /thumb, and keeps its
// thumbnails in the thumb cache, $XDG_CACHE_HOME/burk/thumbs (~/.cache when
// it is unset), never anywhere else.
func TestServeThumbs(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := filepath.Join(home, "assets")
	big := testkit.PNG(t, 512, 384)
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"),
		testkit.File{Path: "Sprites/big.png", Data: big},
		testkit.File{Path: "Sprites/small.png", Data: testkit.PNG(t, 16, 16)},
	)
	url := startServe(t, bin, root)
	thumbs := filepath.Join(home, ".cache", "burk", "thumbs")

	fetch := func(t *testing.T, path string) []byte {
		t.Helper()
		res, err := http.Get(url + path)
		if err != nil {
			t.Fatalf("GET %s: %v", path, err)
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != http.StatusOK {
			t.Fatalf("GET %s: status %d: %s", path, res.StatusCode, body)
		}
		return body
	}

	t.Run("a_large_image_is_scaled_and_kept_in_xdg_cache_home_burk_thumbs", func(t *testing.T) {
		body := fetch(t, "/thumb/"+idOf("assets/kenney.zip", "Sprites/big.png"))
		img, err := png.Decode(bytes.NewReader(body))
		if err != nil {
			t.Fatalf("/thumb of big.png is no png: %v", err)
		}
		if b := img.Bounds(); b.Dx() != 256 || b.Dy() != 192 {
			t.Errorf("thumbnail %d×%d, want 256×192", b.Dx(), b.Dy())
		}
		name := fmt.Sprintf("%08x-%d.png", crc32.ChecksumIEEE(big), len(big))
		kept, err := os.ReadFile(filepath.Join(thumbs, name))
		if err != nil {
			t.Fatalf("no %s in %s: %v", name, thumbs, err)
		}
		if !bytes.Equal(kept, body) {
			t.Errorf("%s is not the thumbnail served", name)
		}
	})

	t.Run("a_small_image_is_served_as_it_is", func(t *testing.T) {
		before, _ := os.ReadDir(thumbs)
		body := fetch(t, "/thumb/"+idOf("assets/kenney.zip", "Sprites/small.png"))
		if raw := fetch(t, "/raw/"+idOf("assets/kenney.zip", "Sprites/small.png")); !bytes.Equal(body, raw) {
			t.Errorf("/thumb of a 16×16 png: %d bytes, not /raw's %d", len(body), len(raw))
		}
		if after, _ := os.ReadDir(thumbs); len(after) != len(before) {
			t.Errorf("the thumb cache went from %d files to %d: a small image needs no thumbnail", len(before), len(after))
		}
	})
}
