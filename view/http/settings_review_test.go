package http

import (
	"net/http"
	"net/http/httptest"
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

func TestPageInjectsSavedTheme(t *testing.T) {
	store := &reviewSettings{value: Settings{Theme: "light"}}
	h := NewSettingsHandler(nil, nil, fstest.MapFS{"index.html": {Data: []byte(`<html lang="en"></html>`)}}, store, nil)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "http://localhost/settings", nil))
	if !strings.Contains(w.Body.String(), `data-theme="light"`) {
		t.Fatalf("page: %s", w.Body)
	}
}
