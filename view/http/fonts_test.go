package http_test

import (
	"bytes"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"burk/view/ui"
)

// TestFontRoutes is GET /fonts/<file>: the ui's two fonts, embedded in the
// binary with the rest of view/ui/static, served as a font from burk
// itself, which the page's font-src 'self' allows.
func TestFontRoutes(t *testing.T) {
	s := newServed(t, ui.Files())

	// monogram ships as ttf or woff2 (decisions/0033 §4).
	monogram := "monogram-extended.ttf"
	if _, err := os.Stat(filepath.Join("..", "ui", "static", "fonts", monogram)); err != nil {
		monogram = "monogram-extended.woff2"
	}
	for _, name := range []string{monogram, "karla.woff2"} {
		t.Run(name+"_is_served_embedded_as_a_font", func(t *testing.T) {
			kind := "font/" + strings.TrimPrefix(filepath.Ext(name), ".")
			want, err := os.ReadFile(filepath.Join("..", "ui", "static", "fonts", name))
			if err != nil {
				t.Fatalf("view/ui/static/fonts/%s: %v", name, err)
			}
			w := get(t, s.h, "/fonts/"+name)
			if w.Code != http.StatusOK || mediaType(w) != kind {
				t.Fatalf("GET /fonts/%s: status %d, Content-Type %q, want 200 %s", name, w.Code, w.Header().Get("Content-Type"), kind)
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
