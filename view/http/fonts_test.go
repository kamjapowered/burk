package http_test

import (
	"bytes"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"burk/view/ui"
)

// TestFontRoutes is GET /fonts/<file>: the ui's two fonts, embedded in the
// binary with the rest of view/ui/static, served as font/woff2 from burk
// itself, which the page's font-src 'self' allows.
func TestFontRoutes(t *testing.T) {
	s := newServed(t, ui.Files())

	for _, name := range []string{"pixelify-sans.woff2", "karla.woff2"} {
		t.Run(name+"_is_served_embedded_as_font_woff2", func(t *testing.T) {
			want, err := os.ReadFile(filepath.Join("..", "ui", "static", "fonts", name))
			if err != nil {
				t.Fatalf("view/ui/static/fonts/%s: %v", name, err)
			}
			w := get(t, s.h, "/fonts/"+name)
			if w.Code != http.StatusOK || mediaType(w) != "font/woff2" {
				t.Fatalf("GET /fonts/%s: status %d, Content-Type %q, want 200 font/woff2", name, w.Code, w.Header().Get("Content-Type"))
			}
			if !bytes.Equal(w.Body.Bytes(), want) {
				t.Errorf("GET /fonts/%s: %d bytes, not view/ui/static/fonts/%s as committed (%d bytes)", name, w.Body.Len(), name, len(want))
			}
		})
	}

	t.Run("an_unknown_font_is_a_404_not_the_page", func(t *testing.T) {
		w := get(t, s.h, "/fonts/nope.woff2")
		if w.Code != http.StatusNotFound {
			t.Errorf("GET /fonts/nope.woff2: status %d, Content-Type %q, want 404", w.Code, w.Header().Get("Content-Type"))
		}
	})
}
