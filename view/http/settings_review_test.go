package http

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

type reviewSettings struct{ value Settings }

func (s *reviewSettings) Read() (Settings, error) { return s.value, nil }
func (s *reviewSettings) Write(v Settings) error  { s.value = v; return nil }

func TestSettingsRejectInvalidRoots(t *testing.T) {
	store := &reviewSettings{}
	h := NewSettingsHandler(nil, nil, fstest.MapFS{}, store, nil)
	for _, body := range []string{`{"roots":[""]}`, `{"roots":["/a/same","/b/same"]}`} {
		req := httptest.NewRequest(http.MethodPut, "http://localhost/api/settings", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code != http.StatusBadRequest {
			t.Errorf("%s: %d %s", body, w.Code, w.Body)
		}
	}
}

func TestSettingsRejectRootsWithTheSameResolvedName(t *testing.T) {
	home := filepath.Join(t.TempDir(), "assets")
	t.Setenv("HOME", home)
	store := &reviewSettings{}
	h := NewSettingsHandler(nil, nil, fstest.MapFS{}, store, nil)
	for _, roots := range [][]string{{"~", home}, {"some/../assets", home}} {
		body, err := json.Marshal(Settings{Roots: roots})
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPut, "http://localhost/api/settings", strings.NewReader(string(body)))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code != http.StatusBadRequest {
			t.Errorf("roots %q: %d %s", roots, w.Code, w.Body)
		}
	}
}

func TestPageInjectsSavedTheme(t *testing.T) {
	store := &reviewSettings{value: Settings{Theme: "light"}}
	h := NewSettingsHandler(nil, nil, fstest.MapFS{"index.html": {Data: []byte(`<html lang="en"></html>`)}}, store, nil)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "http://localhost/settings", nil))
	if !strings.Contains(w.Body.String(), `data-theme="light"`) {
		t.Fatalf("page: %s", w.Body)
	}
}
