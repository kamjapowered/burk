package http_test

import (
	"bytes"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

// TestRaw is GET /raw/{id}: an asset's bytes, read out of its pack (nested
// zips included), decompressed once into the lru and served with
// http.ServeContent, so a range request gets the right bytes and audio seeks.
func TestRaw(t *testing.T) {
	s := newServed(t, nil)
	raw := func(key, path string) string { return "/raw/" + idOf(key, path) }

	t.Run("each_file_is_served_whole_with_its_content_type", func(t *testing.T) {
		cases := []struct{ name, key, path, mediaType string }{
			{"a_deflated_png", kenneyKey, "Sprites/door_open.png", "image/png"},
			{"a_stored_png", kenneyKey, "Sprites/stored.png", "image/png"},
			{"an_ogg", kenneyKey, "Audio/door_open.ogg", "audio/ogg"},
			{"a_wav", kenneyKey, "Audio/rain.wav", "audio/wav"},
			{"an_svg_as_image_svg_xml", kenneyKey, "Vector/door.svg", "image/svg+xml"},
			{"a_ttf", kenneyKey, "Fonts/blocky.ttf", "font/ttf"},
			{"a_nested_zips_entry", extraKey, "blip.wav", "audio/wav"},
			{"a_folder_packs_file", soundsKey, "thunder.wav", "audio/wav"},
			// a pack's html served as html would run on burk's own origin.
			{"html_is_never_served_as_html", kenneyKey, "Pages/index.html", "application/octet-stream"},
		}
		for _, c := range cases {
			t.Run(c.name, func(t *testing.T) {
				w := get(t, s.h, raw(c.key, c.path))
				want := s.files[c.key+"!/"+c.path]
				if w.Code != http.StatusOK {
					t.Fatalf("status %d, want 200: %s", w.Code, w.Body)
				}
				if !bytes.Equal(w.Body.Bytes(), want) {
					t.Errorf("served %d bytes, not the %d of %s!/%s", w.Body.Len(), len(want), c.key, c.path)
				}
				if got := mediaType(w); got != c.mediaType {
					t.Errorf("Content-Type %q, want %s", w.Header().Get("Content-Type"), c.mediaType)
				}
				if got := w.Header().Get("Content-Length"); got != strconv.Itoa(len(want)) {
					t.Errorf("Content-Length %q, want %d", got, len(want))
				}
				if got := w.Header().Get("Accept-Ranges"); got != "bytes" {
					t.Errorf("Accept-Ranges %q, want bytes: audio could not seek", got)
				}
			})
		}
	})

	t.Run("a_range_request_gets_206_and_the_bytes_asked_for", func(t *testing.T) {
		data := s.files[kenneyKey+"!/Audio/rain.wav"]
		cases := []struct {
			name, rng  string
			start, end int // inclusive
		}{
			{"the_middle", "bytes=100-199", 100, 199},
			{"from_an_offset_to_the_end", fmt.Sprintf("bytes=%d-", len(data)-10), len(data) - 10, len(data) - 1},
			{"the_last_bytes", "bytes=-16", len(data) - 16, len(data) - 1},
		}
		for _, c := range cases {
			t.Run(c.name, func(t *testing.T) {
				w := get(t, s.h, raw(kenneyKey, "Audio/rain.wav"), "Range", c.rng)
				if w.Code != http.StatusPartialContent {
					t.Fatalf("Range %s: status %d, want 206", c.rng, w.Code)
				}
				if !bytes.Equal(w.Body.Bytes(), data[c.start:c.end+1]) {
					t.Errorf("Range %s: %d bytes, not bytes %d-%d of rain.wav", c.rng, w.Body.Len(), c.start, c.end)
				}
				want := fmt.Sprintf("bytes %d-%d/%d", c.start, c.end, len(data))
				if got := w.Header().Get("Content-Range"); got != want {
					t.Errorf("Content-Range %q, want %q", got, want)
				}
			})
		}
	})

	t.Run("a_range_in_a_nested_zips_entry", func(t *testing.T) {
		data := s.files[extraKey+"!/blip.wav"]
		w := get(t, s.h, raw(extraKey, "blip.wav"), "Range", "bytes=44-99")
		if w.Code != http.StatusPartialContent || !bytes.Equal(w.Body.Bytes(), data[44:100]) {
			t.Errorf("status %d, %d bytes, want 206 and bytes 44-99 of blip.wav", w.Code, w.Body.Len())
		}
	})

	t.Run("a_range_past_the_end_is_416", func(t *testing.T) {
		data := s.files[kenneyKey+"!/Audio/rain.wav"]
		w := get(t, s.h, raw(kenneyKey, "Audio/rain.wav"), "Range", fmt.Sprintf("bytes=%d-", len(data)+10))
		if w.Code != http.StatusRequestedRangeNotSatisfiable {
			t.Errorf("status %d, want 416", w.Code)
		}
	})

	t.Run("an_unknown_id_is_a_404_json_error", func(t *testing.T) {
		wantJSONError(t, get(t, s.h, "/raw/zzzzzzzzzz"), http.StatusNotFound)
	})

	t.Run("raw_without_an_id_is_a_404", func(t *testing.T) {
		if w := get(t, s.h, "/raw/"); w.Code != http.StatusNotFound {
			t.Errorf("GET /raw/: status %d, want 404", w.Code)
		}
	})

	// opened in a tab, an svg is a document and its scripts would run on
	// burk's origin: a sandbox makes it an opaque origin with no script.
	t.Run("an_svg_or_html_is_sandboxed", func(t *testing.T) {
		for _, path := range []string{"Vector/door.svg", "Pages/index.html"} {
			csp := get(t, s.h, raw(kenneyKey, path)).Header().Get("Content-Security-Policy")
			if !strings.Contains(csp, "sandbox") {
				t.Errorf("GET /raw of %s: Content-Security-Policy %q, want a sandbox", path, csp)
			}
			if strings.Contains(csp, "allow-scripts") || strings.Contains(csp, "allow-same-origin") {
				t.Errorf("GET /raw of %s: Content-Security-Policy %q lets it script or keep the origin", path, csp)
			}
		}
	})

	t.Run("raw_is_get_only", func(t *testing.T) {
		w := do(t, s.h, http.MethodPost, raw(kenneyKey, "Sprites/door_open.png"), "Content-Type", "application/json")
		if w.Code != http.StatusMethodNotAllowed {
			t.Errorf("POST /raw as json: status %d, want 405", w.Code)
		}
	})
}

// TestRawLRU is the lru: an entry read once is served again without opening
// its pack, a nested zip's included.
func TestRawLRU(t *testing.T) {
	s := newServed(t, nil)
	for _, c := range []struct{ name, key, path string }{
		{"a_zips_entry", kenneyKey, "Audio/door_open.ogg"},
		{"a_nested_zips_entry", extraKey, "blip.wav"},
		{"a_folder_packs_file", soundsKey, "thunder.wav"},
	} {
		t.Run(c.name, func(t *testing.T) {
			target := "/raw/" + idOf(c.key, c.path)
			s.opens.Store(0)
			if w := get(t, s.h, target); w.Code != http.StatusOK {
				t.Fatalf("first GET: status %d, want 200", w.Code)
			}
			if s.opens.Load() == 0 {
				t.Fatalf("first GET opened nothing: it cannot have read the pack")
			}
			s.opens.Store(0)
			w := get(t, s.h, target, "Range", "bytes=0-3")
			if w.Code != http.StatusPartialContent || !bytes.Equal(w.Body.Bytes(), s.files[c.key+"!/"+c.path][:4]) {
				t.Errorf("second GET: status %d, %q, want 206 and the first 4 bytes", w.Code, w.Body.Bytes())
			}
			if n := s.opens.Load(); n != 0 {
				t.Errorf("second GET opened %d roots or zips, want 0: served from the lru", n)
			}
		})
	}
}
