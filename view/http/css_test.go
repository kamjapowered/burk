package http_test

import (
	"bytes"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"burk/view/ui"
)

// TestCSSRoutes is GET /css/<file>: each screen's stylesheet, embedded with
// the rest of view/ui/static, served as text/css from burk itself, which
// the page's default-src 'self' allows.
func TestCSSRoutes(t *testing.T) {
	s := newServed(t, ui.Files())

	for _, name := range []string{"bar.css", "search.css", "side.css", "screens.css"} {
		t.Run(name+"_is_served_embedded_as_text_css", func(t *testing.T) {
			want, err := os.ReadFile(filepath.Join("..", "ui", "static", "css", name))
			if err != nil {
				t.Fatalf("view/ui/static/css/%s: %v", name, err)
			}
			w := get(t, s.h, "/css/"+name)
			if w.Code != http.StatusOK || mediaType(w) != "text/css" {
				t.Fatalf("GET /css/%s: status %d, Content-Type %q, want 200 text/css", name, w.Code, w.Header().Get("Content-Type"))
			}
			if !bytes.Equal(w.Body.Bytes(), want) {
				t.Errorf("GET /css/%s: %d bytes, not view/ui/static/css/%s as committed (%d bytes)", name, w.Body.Len(), name, len(want))
			}
		})
	}

	for _, target := range []string{"/css/nope.css", "/css/bar.txt"} {
		t.Run("not_a_stylesheet_"+filepath.Base(target)+"_is_a_404_not_the_page", func(t *testing.T) {
			if w := get(t, s.h, target); w.Code != http.StatusNotFound {
				t.Errorf("GET %s: status %d, want 404", target, w.Code)
			}
		})
	}
}
