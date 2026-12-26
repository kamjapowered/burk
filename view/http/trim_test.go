package http_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"burk/adapter/audio"
	"burk/adapter/conf"
	"burk/adapter/gamedir"
	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// newTrimServed is a handler over one folder pack, sfx/hit.wav, with the real
// trimmer, and the game demo whose assets folder it returns.
func newTrimServed(t *testing.T) (h http.Handler, assets string) {
	t.Helper()
	root := filepath.Join(t.TempDir(), "assets")
	testkit.WriteFiles(t, filepath.Join(root, "sfx"), testkit.File{Path: "hit.wav", Data: testkit.ToneWAV(4000, 800, 4000)}, testkit.File{Path: "room.wav", Data: testkit.RoomToneWAV()})
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	games := t.TempDir()
	if err := os.Mkdir(filepath.Join(games, "demo"), 0o755); err != nil {
		t.Fatal(err)
	}
	x := service.NewIndex(packfs.Opener{}, st).
		WithCache(packfs.NewLRU(1 << 20)).
		WithLicences(conf.LicenceFile(filepath.Join(t.TempDir(), "licences.json"))).
		WithGames(gamedir.Games(games)).
		WithTrimmer(audio.Trimmer{})
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	return httpview.NewHandler(x, roots, fstest.MapFS{}), filepath.Join(games, "demo", "assets")
}

func TestRawTrim(t *testing.T) {
	t.Run("trim=1_serves_the_trimmed_wav_with_ranges", func(t *testing.T) {
		h, _ := newTrimServed(t)
		target := "/raw/" + idOf("assets/sfx", "hit.wav")
		whole := get(t, h, target)
		w := get(t, h, target+"?trim=1")
		if w.Code != http.StatusOK || mediaType(w) != "audio/wav" {
			t.Fatalf("status %d, %s, want 200 audio/wav", w.Code, mediaType(w))
		}
		body := w.Body.Bytes()
		if len(body) < 1600 || len(body) >= whole.Body.Len()/2 || !bytes.HasPrefix(body, []byte("RIFF")) {
			t.Fatalf("%d bytes of %d, want a shorter wav holding the tone", len(body), whole.Body.Len())
		}
		part := get(t, h, target+"?trim=1", "Range", "bytes=40-139")
		if part.Code != http.StatusPartialContent || !bytes.Equal(part.Body.Bytes(), body[40:140]) {
			t.Errorf("range: status %d, %d bytes, want 206 with bytes 40-139 of the trimmed wav", part.Code, part.Body.Len())
		}
	})
}

func TestExportRouteTrim(t *testing.T) {
	t.Run("trim_cuts_audio_records_it_and_conflicts_with_an_untrimmed_export", func(t *testing.T) {
		h, assets := newTrimServed(t)
		id := idOf("assets/sfx", "hit.wav")
		send := func(trim bool) *httptest.ResponseRecorder {
			body := `{"game":"demo","items":[{"id":"` + id + `"}]}`
			if trim {
				body = strings.TrimSuffix(body, "}") + `,"trim":true}`
			}
			return post(t, h, "/api/export", body)
		}
		planOf(t, send(true))
		got, err := os.ReadFile(filepath.Join(assets, "audio", "hit.wav"))
		if err != nil || len(got) >= len(testkit.ToneWAV(4000, 800, 4000))/2 {
			t.Errorf("hit.wav is %d bytes, %v, want trimmed", len(got), err)
		}
		manifest, err := os.ReadFile(filepath.Join(assets, "burk.json"))
		if err != nil || !strings.Contains(string(manifest), `"trimmed": true`) {
			t.Errorf("burk.json %s, %v, want trimmed true", manifest, err)
		}
		if w := send(false); w.Code != http.StatusConflict {
			t.Errorf("untrimmed over trimmed: status %d: %s, want 409", w.Code, w.Body)
		}
	})
}

// memorySettings is a SettingsStore in memory.
type memorySettings struct{ v httpview.Settings }

func (m *memorySettings) Read() (httpview.Settings, error) { return m.v, nil }
func (m *memorySettings) Write(v httpview.Settings) error  { m.v = v; return nil }

func TestSettingsStripAudioSilence(t *testing.T) {
	t.Run("put_saves_strip_audio_silence_and_get_answers_it", func(t *testing.T) {
		t.Setenv("HOME", t.TempDir())
		store := &memorySettings{}
		h := httpview.NewSettingsHandler(nil, nil, fstest.MapFS{}, store, nil)
		check := func(w *httptest.ResponseRecorder, v bool) {
			t.Helper()
			var doc map[string]any
			if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &doc) != nil || doc["strip_audio_silence"] != v {
				t.Errorf("status %d: %s, want strip_audio_silence %v", w.Code, w.Body, v)
			}
		}
		check(get(t, h, "/api/settings"), false)
		r := httptest.NewRequest(http.MethodPut, "/api/settings", strings.NewReader(`{"roots":[],"games":"","strip_audio_silence":true}`))
		r.Host = "127.0.0.1:8095"
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		check(w, true)
		if !store.v.StripAudioSilence {
			t.Error("the store was not given strip_audio_silence")
		}
		check(get(t, h, "/api/settings"), true)
	})
}

func TestRawTrimThresholdAndRanges(t *testing.T) {
	h, _ := newTrimServed(t)
	raw := "/raw/" + idOf("assets/sfx", "room.wav") + "?trim=1"
	for _, c := range []struct {
		query  string
		frames int
	}{
		{"", 24040}, {"&db=-50", 32000}, {"&db=-36", 16040}, {"&db=-30", 8040}, {"&db=-40", 24040}, {"&db=-50", 32000},
	} {
		w := get(t, h, raw+c.query)
		if w.Code != 200 || w.Body.Len() != 44+2*c.frames {
			t.Errorf("%q: status %d, %d bytes, want 200 and %d", c.query, w.Code, w.Body.Len(), 44+2*c.frames)
			continue
		}
		part := get(t, h, raw+c.query, "Range", "bytes=40-49")
		if part.Code != 206 || !bytes.Equal(part.Body.Bytes(), w.Body.Bytes()[40:50]) {
			t.Errorf("%q: range status %d, bytes %x, want 206 and %x", c.query, part.Code, part.Body.Bytes(), w.Body.Bytes()[40:50])
		}
	}
}
