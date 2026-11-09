package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	httpview "burk/view/http"
	"burk/view/ui"
)

// searchOf decodes w as /api/search's answer, failing unless it is a 200
// json SearchResult.
func searchOf(t *testing.T, w *httptest.ResponseRecorder) httpview.SearchResult {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("status %d, want 200: %s", w.Code, w.Body)
	}
	if mt := mediaType(w); mt != "application/json" {
		t.Errorf("Content-Type %q, want application/json", w.Header().Get("Content-Type"))
	}
	var page httpview.SearchResult
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatalf("not a SearchResult: %v: %s", err, w.Body)
	}
	return page
}

func hitIDs(page httpview.SearchResult) []string {
	var ids []string
	for _, h := range page.Hits {
		ids = append(ids, h.ID)
	}
	slices.Sort(ids)
	return ids
}

func sortedIDs(ids ...string) []string {
	slices.Sort(ids)
	return ids
}

// TestSearchRoute is GET /api/search: burk search's use case, as json.
func TestSearchRoute(t *testing.T) {
	s := newServed(t, nil)
	doorPNG := idOf(kenneyKey, "Sprites/door_open.png")
	doorOGG := idOf(kenneyKey, "Audio/door_open.ogg")
	doorSVG := idOf(kenneyKey, "Vector/door.svg")
	search := func(t *testing.T, target string) httpview.SearchResult {
		t.Helper()
		return searchOf(t, get(t, s.h, target))
	}

	t.Run("q_finds_the_assets_holding_its_words", func(t *testing.T) {
		page := search(t, "/api/search?q=door")
		if want := sortedIDs(doorPNG, doorOGG, doorSVG); !slices.Equal(hitIDs(page), want) || page.Total != 3 {
			t.Errorf("q=door: total %d, hits %q, want 3: %q", page.Total, hitIDs(page), want)
		}
	})

	t.Run("a_hit_carries_its_facts_and_its_pack_name", func(t *testing.T) {
		page := search(t, "/api/search?q=door&kind=image")
		var png *httpview.Asset
		for i := range page.Hits {
			if page.Hits[i].ID == doorPNG {
				png = &page.Hits[i]
			}
		}
		if png == nil {
			t.Fatalf("q=door&kind=image: no hit %s: %+v", doorPNG, page.Hits)
		}
		want := httpview.Asset{ID: doorPNG, Kind: "image", Pack: kenneyKey, PackName: "kenney", Path: "Sprites/door_open.png",
			Size: int64(len(s.files[kenneyKey+"!/Sprites/door_open.png"])), Width: 8, Height: 8}
		if png.ID != want.ID || png.Kind != want.Kind || png.Pack != want.Pack || png.PackName != want.PackName ||
			png.Path != want.Path || png.Size != want.Size || png.Width != want.Width || png.Height != want.Height {
			t.Errorf("hit %+v, want %+v", *png, want)
		}
	})

	t.Run("kind_filters", func(t *testing.T) {
		page := search(t, "/api/search?q=door&kind=image")
		if want := sortedIDs(doorPNG, doorSVG); !slices.Equal(hitIDs(page), want) {
			t.Errorf("q=door&kind=image: %q, want %q", hitIDs(page), want)
		}
	})

	t.Run("pack_filters_by_name_with_the_zips_nested_in_it", func(t *testing.T) {
		page := search(t, "/api/search?q=wav&pack=kenney")
		want := sortedIDs(idOf(kenneyKey, "Audio/rain.wav"), idOf(extraKey, "blip.wav"))
		if !slices.Equal(hitIDs(page), want) {
			t.Errorf("q=wav&pack=kenney: %q, want %q (not the sounds folder's)", hitIDs(page), want)
		}
	})

	t.Run("a_nested_zips_asset_is_found", func(t *testing.T) {
		page := search(t, "/api/search?q=blip")
		if len(page.Hits) != 1 || page.Hits[0].ID != idOf(extraKey, "blip.wav") || page.Hits[0].Pack != extraKey {
			t.Errorf("q=blip: %+v, want the blip.wav of %s", page.Hits, extraKey)
		}
	})

	t.Run("limit_caps_the_hits_not_the_total", func(t *testing.T) {
		page := search(t, "/api/search?q=door&limit=1")
		if len(page.Hits) != 1 || page.Total != 3 {
			t.Errorf("q=door&limit=1: %d hits of %d, want 1 of 3", len(page.Hits), page.Total)
		}
	})

	t.Run("no_hits_is_an_empty_list_not_null", func(t *testing.T) {
		w := get(t, s.h, "/api/search?q=zzzz")
		page := searchOf(t, w)
		if page.Total != 0 || !strings.Contains(w.Body.String(), `"hits":[]`) {
			t.Errorf("q=zzzz: %s, want total 0 and hits []", w.Body)
		}
	})

	t.Run("a_bad_query_is_a_400_json_error", func(t *testing.T) {
		for _, target := range []string{
			"/api/search", "/api/search?q=", "/api/search?q=door&kind=nope",
			"/api/search?q=door&limit=0", "/api/search?q=door&limit=many",
		} {
			t.Run(target, func(t *testing.T) { wantJSONError(t, get(t, s.h, target), http.StatusBadRequest) })
		}
	})
}

// TestAssetRoute is GET /api/assets/{id}: burk info of an asset, as json.
func TestAssetRoute(t *testing.T) {
	s := newServed(t, nil)

	t.Run("an_asset_by_id", func(t *testing.T) {
		id := idOf(kenneyKey, "Audio/rain.wav")
		w := get(t, s.h, "/api/assets/"+id)
		if w.Code != http.StatusOK || mediaType(w) != "application/json" {
			t.Fatalf("status %d, Content-Type %q, want 200 json: %s", w.Code, w.Header().Get("Content-Type"), w.Body)
		}
		var a httpview.Asset
		if err := json.Unmarshal(w.Body.Bytes(), &a); err != nil {
			t.Fatalf("not an Asset: %v: %s", err, w.Body)
		}
		data := s.files[kenneyKey+"!/Audio/rain.wav"]
		if a.ID != id || a.Kind != "audio" || a.Pack != kenneyKey || a.Path != "Audio/rain.wav" ||
			a.Size != int64(len(data)) || a.DurationMS != 1000 {
			t.Errorf("asset %+v, want rain.wav: audio, %s, %d bytes, 1000 ms", a, kenneyKey, len(data))
		}
		if !regexp.MustCompile(`^[0-9a-f]{8}$`).MatchString(a.CRC32) {
			t.Errorf("crc32 %q, want 8 hex digits", a.CRC32)
		}
	})

	t.Run("an_unknown_id_is_a_404_json_error", func(t *testing.T) {
		wantJSONError(t, get(t, s.h, "/api/assets/zzzzzzzzzz"), http.StatusNotFound)
	})

	t.Run("a_pack_name_is_not_an_asset", func(t *testing.T) {
		wantJSONError(t, get(t, s.h, "/api/assets/kenney"), http.StatusNotFound)
	})

	t.Run("an_unknown_api_path_is_a_404_json_error_not_the_page", func(t *testing.T) {
		for _, target := range []string{"/api/nope", "/api/", "/api/assets/"} {
			t.Run(target, func(t *testing.T) { wantJSONError(t, get(t, s.h, target), http.StatusNotFound) })
		}
	})
}

// TestAppRoutes is the app's files: index.html for every path the app
// routes, the bundle and the stylesheet as they are.
func TestAppRoutes(t *testing.T) {
	s := newServed(t, nil)

	t.Run("the_root_and_every_non_api_path_is_index_html", func(t *testing.T) {
		for _, target := range []string{"/", "/a/abc1234567", "/p/assets/kenney.zip", "/export", "/no/such/page"} {
			w := get(t, s.h, target)
			if w.Code != http.StatusOK || mediaType(w) != "text/html" || w.Body.String() != indexMarker {
				t.Errorf("GET %s: status %d, %q, %q, want 200 text/html index.html", target, w.Code, w.Header().Get("Content-Type"), w.Body)
			}
		}
	})

	t.Run("app_js_and_style_css_are_served_as_they_are", func(t *testing.T) {
		cases := []struct{ target, mediaType, body string }{
			{"/app.js", "text/javascript", appMarker},
			{"/style.css", "text/css", styleMarker},
		}
		for _, c := range cases {
			w := get(t, s.h, c.target)
			if w.Code != http.StatusOK || mediaType(w) != c.mediaType || w.Body.String() != c.body {
				t.Errorf("GET %s: status %d, %q, %q, want 200 %s %q", c.target, w.Code, w.Header().Get("Content-Type"), w.Body, c.mediaType, c.body)
			}
		}
	})

	t.Run("the_embedded_files_are_view_ui_static", func(t *testing.T) {
		s := newServed(t, ui.Files())
		for _, name := range []string{"index.html", "app.js", "style.css"} {
			want, err := os.ReadFile(filepath.Join("..", "ui", "static", name))
			if err != nil {
				t.Fatal(err)
			}
			target := "/" + name
			if name == "index.html" {
				target = "/"
			}
			if w := get(t, s.h, target); w.Code != http.StatusOK || w.Body.String() != string(want) {
				t.Errorf("GET %s: status %d, not view/ui/static/%s as committed", target, w.Code, name)
			}
		}
	})
}
