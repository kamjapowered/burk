package http

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func TestSettingsAndPageRespondWhileRebuilding(t *testing.T) {
	started := make(chan struct{})
	release := make(chan struct{})
	done := make(chan struct{})
	h := NewSettingsHandler(nil, nil, fstest.MapFS{"index.html": {Data: []byte(`<html lang="en"></html>`)}}, &reviewSettings{value: Settings{Theme: "light"}}, nil, func() error {
		close(started)
		<-release
		return errors.New("test stopped the rebuild")
	})
	go func() {
		defer close(done)
		req := httptest.NewRequest(http.MethodPost, "http://localhost/api/cache/rebuild", strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		h.ServeHTTP(httptest.NewRecorder(), req)
	}()
	defer func() { close(release); <-done }()
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("rebuild did not acquire the refresh lock")
	}
	for _, c := range []struct{ path, want string }{{"/api/settings", `"theme":"light"`}, {"/settings", `data-theme="light"`}} {
		answer := make(chan *httptest.ResponseRecorder, 1)
		go func() {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "http://localhost"+c.path, nil))
			answer <- w
		}()
		select {
		case w := <-answer:
			if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), c.want) {
				t.Errorf("%s: %d %s", c.path, w.Code, w.Body)
			}
		case <-time.After(2 * time.Second):
			t.Fatalf("%s blocked behind a rebuild", c.path)
		}
	}
}
