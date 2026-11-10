package http_test

import (
	"bytes"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"burk/view/ui"
)

// TestSpriteRoutes is GET /sprites/<file>: the ui's pixel svgs, embedded
// with the rest of view/ui/static, served as image/svg+xml from burk itself,
// which the page's default-src 'self' allows for css images.
func TestSpriteRoutes(t *testing.T) {
	s := newServed(t, ui.Files())

	for _, name := range []string{"jar.svg", "coin.svg", "bag.svg", "audio.svg", "remove.svg"} {
		t.Run(name+"_is_served_embedded_as_image_svg_xml", func(t *testing.T) {
			want, err := os.ReadFile(filepath.Join("..", "ui", "static", "sprites", name))
			if err != nil {
				t.Fatalf("view/ui/static/sprites/%s: %v", name, err)
			}
			w := get(t, s.h, "/sprites/"+name)
			if w.Code != http.StatusOK || mediaType(w) != "image/svg+xml" {
				t.Fatalf("GET /sprites/%s: status %d, Content-Type %q, want 200 image/svg+xml", name, w.Code, w.Header().Get("Content-Type"))
			}
			if !bytes.Equal(w.Body.Bytes(), want) {
				t.Errorf("GET /sprites/%s: %d bytes, not view/ui/static/sprites/%s as committed (%d bytes)", name, w.Body.Len(), name, len(want))
			}
			if got := w.Header().Get("Content-Security-Policy"); got != "default-src 'none'" {
				t.Errorf("GET /sprites/%s: Content-Security-Policy %q, want default-src 'none'", name, got)
			}
		})
	}

	for _, target := range []string{"/sprites/nope.svg", "/sprites/jar.png"} {
		t.Run("not_a_sprite_"+filepath.Base(target)+"_is_a_404_not_the_page", func(t *testing.T) {
			w := get(t, s.h, target)
			if w.Code != http.StatusNotFound {
				t.Errorf("GET %s: status %d, want 404", target, w.Code)
			}
		})
	}
}
