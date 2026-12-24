package http_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"burk/adapter/conf"
	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	httpview "burk/view/http"
)

func shortlistFixture(t *testing.T) (http.Handler, string, string, conf.ShortlistFile) {
	t.Helper()
	root, _ := writeServeRoot(t, t.TempDir())
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	file := conf.ShortlistFile(filepath.Join(t.TempDir(), "shortlists.json"))
	x := service.NewIndex(packfs.Opener{}, st).WithShortlists(file)
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	a, b := idOf(kenneyKey, "Sprites/door_open.png"), idOf(kenneyKey, "Audio/rain.wav")
	if err := x.CreateShortlist("z-open", []string{a, b}, "agent note"); err != nil {
		t.Fatal(err)
	}
	if err := x.CreateShortlist("a-closed", []string{a}, "old"); err != nil {
		t.Fatal(err)
	}
	if err := x.CloseShortlist("a-closed"); err != nil {
		t.Fatal(err)
	}
	return httpview.NewHandler(x, roots, fstest.MapFS{"index.html": {Data: []byte("index")}}), a, b, file
}

func shortlistRequest(h http.Handler, method, path, body, contentType, host string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Host = host
	if contentType != "" {
		r.Header.Set("Content-Type", contentType)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}
func shortlistJSON(t *testing.T, w *httptest.ResponseRecorder, v interface{}) {
	t.Helper()
	if w.Code != 200 {
		t.Fatalf("status %d, want 200: %s", w.Code, w.Body)
	}
	if mediaType(w) != "application/json" {
		t.Fatalf("content type %q", w.Header().Get("Content-Type"))
	}
	if err := json.Unmarshal(w.Body.Bytes(), v); err != nil {
		t.Fatal(err)
	}
}
func TestShortlistListAndDetail(t *testing.T) {
	h, a, b, _ := shortlistFixture(t)
	t.Run("open and all sorted", func(t *testing.T) {
		var open, all httpview.ShortlistsResponse
		shortlistJSON(t, get(t, h, "/api/shortlists"), &open)
		shortlistJSON(t, get(t, h, "/api/shortlists?all=1"), &all)
		if len(open.Shortlists) != 1 || open.Shortlists[0].Name != "z-open" || open.Shortlists[0].Note != "agent note" || open.Shortlists[0].Pending != 2 {
			t.Fatalf("open: %+v", open)
		}
		if len(all.Shortlists) != 2 || all.Shortlists[0].Name != "a-closed" || !all.Shortlists[0].Closed || all.Shortlists[1].Name != "z-open" {
			t.Fatalf("all: %+v", all)
		}
	})
	t.Run("detail retains order and resolves assets", func(t *testing.T) {
		var got httpview.ShortlistResponse
		shortlistJSON(t, get(t, h, "/api/shortlists/z-open"), &got)
		d := got.Shortlist
		if d.Name != "z-open" || d.Note != "agent note" || d.Closed || len(d.Items) != 2 {
			t.Fatalf("detail: %+v", d)
		}
		if d.Items[0].ID != a || d.Items[1].ID != b || d.Items[0].Status != "pending" || d.Items[0].Asset == nil {
			t.Fatalf("items: %+v", d.Items)
		}
	})
	t.Run("unknown", func(t *testing.T) { wantJSONError(t, get(t, h, "/api/shortlists/absent"), 404) })
}
func TestShortlistDecisionsAndClose(t *testing.T) {
	h, a, b, file := shortlistFixture(t)
	req := func(method, path, body string) *httptest.ResponseRecorder {
		return shortlistRequest(h, method, path, body, "application/json", "localhost:8095")
	}
	t.Run("persist decisions and reset", func(t *testing.T) {
		var got httpview.ShortlistResponse
		shortlistJSON(t, req("PUT", "/api/shortlists/z-open/decide", fmt.Sprintf(`{"pick":[%q],"reject":[%q]}`, a, b)), &got)
		if len(got.Shortlist.Items) != 2 || got.Shortlist.Items[0].Status != "picked" || got.Shortlist.Items[1].Status != "rejected" {
			t.Fatalf("decisions: %+v", got)
		}
		shortlistJSON(t, req("PUT", "/api/shortlists/z-open/decide", fmt.Sprintf(`{"reset":[%q]}`, a)), &got)
		if got.Shortlist.Items[0].Status != "pending" {
			t.Fatalf("reset: %+v", got)
		}
		lists, err := file.Read()
		if err != nil {
			t.Fatal(err)
		}
		if lists["z-open"].Items[0].Status != model.StatusPending || lists["z-open"].Items[1].Status != model.StatusRejected {
			t.Fatalf("persisted: %+v", lists)
		}
	})
	t.Run("invalid is atomic", func(t *testing.T) {
		for _, body := range []string{`{}`, `not json`, fmt.Sprintf(`{"pick":[%q],"reject":[%q]}`, a, a), fmt.Sprintf(`{"pick":[%q,"unknown"]}`, a)} {
			w := req("PUT", "/api/shortlists/z-open/decide", body)
			wantJSONError(t, w, 400)
		}
		lists, err := file.Read()
		if err != nil {
			t.Fatal(err)
		}
		if lists["z-open"].Items[0].Status != model.StatusPending {
			t.Fatal("invalid decision changed item")
		}
	})
	t.Run("unknown and closed", func(t *testing.T) {
		body := fmt.Sprintf(`{"pick":[%q]}`, a)
		wantJSONError(t, req("PUT", "/api/shortlists/absent/decide", body), 404)
		wantJSONError(t, req("PUT", "/api/shortlists/a-closed/decide", body), 409)
		wantJSONError(t, req("POST", "/api/shortlists/absent/close", `{}`), 404)
	})
	t.Run("close", func(t *testing.T) {
		var got httpview.ShortlistResponse
		shortlistJSON(t, req("POST", "/api/shortlists/z-open/close", `{}`), &got)
		if !got.Shortlist.Closed {
			t.Fatal("not closed")
		}
		wantJSONError(t, req("PUT", "/api/shortlists/z-open/decide", fmt.Sprintf(`{"pick":[%q]}`, a)), 409)
	})
}
func TestShortlistGuards(t *testing.T) {
	h, _, _, _ := shortlistFixture(t)
	for _, route := range []struct{ method, path string }{{"PUT", "/api/shortlists/z-open/decide"}, {"POST", "/api/shortlists/z-open/close"}} {
		t.Run(route.method, func(t *testing.T) {
			wantJSONError(t, shortlistRequest(h, route.method, route.path, `{}`, "text/plain", "localhost"), 415)
			wantJSONError(t, shortlistRequest(h, route.method, route.path, `{}`, "application/json", "evil.example"), 403)
		})
	}
}
func TestShortlistMissingAsset(t *testing.T) {
	h, _, _, file := shortlistFixture(t)
	err := file.Update(func(lists map[string]model.Shortlist) error {
		lists["missing"] = model.Shortlist{CreatedAt: time.Now(), Items: []model.ShortlistItem{{Locator: "assets/missing.zip!/gone.png", Status: model.StatusPending}}}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	var got httpview.ShortlistResponse
	shortlistJSON(t, get(t, h, "/api/shortlists/missing"), &got)
	if len(got.Shortlist.Items) != 1 || !got.Shortlist.Items[0].Missing || got.Shortlist.Items[0].Asset != nil {
		t.Fatalf("missing: %+v", got)
	}
}
