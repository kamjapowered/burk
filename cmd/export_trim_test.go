package cmd

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"burk/testkit"
)

// setupTrim builds a root of one folder pack, sfx/hit.wav, and two games.
func setupTrim(t *testing.T, config string) (home string) {
	t.Helper()
	home = isolate(t)
	testkit.WriteFiles(t, filepath.Join(home, "assets", "sfx"),
		testkit.File{Path: "hit.wav", Data: testkit.ToneWAV(4000, 800, 4000)})
	writeConfig(t, home, config)
	for _, game := range []string{"demo", "other"} {
		if err := os.MkdirAll(filepath.Join(home, "games", game), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	return home
}

// wantExported fails unless game's audio/hit.wav is the trimmed or the whole
// clip, and burk.json records it so.
func wantExported(t *testing.T, home, game string, trimmed bool) {
	t.Helper()
	assets := filepath.Join(home, "games", game, "assets")
	whole := len(testkit.ToneWAV(4000, 800, 4000))
	got := len(readFile(t, filepath.Join(assets, "audio", "hit.wav")))
	if trimmed && (got == 0 || got >= whole/2) || !trimmed && got != whole {
		t.Errorf("%s: hit.wav is %d bytes of %d, want trimmed %v", game, got, whole, trimmed)
	}
	var doc struct {
		Files []struct {
			Size    int  `json:"size"`
			Trimmed bool `json:"trimmed"`
		} `json:"files"`
	}
	if err := json.Unmarshal([]byte(readFile(t, filepath.Join(assets, "burk.json"))), &doc); err != nil || len(doc.Files) != 1 {
		t.Fatalf("%s: burk.json: %v, %+v, want one file", game, err, doc)
	}
	if f := doc.Files[0]; f.Trimmed != trimmed || f.Size != got {
		t.Errorf("%s: burk.json records %+v, want trimmed %v and size %d", game, f, trimmed, got)
	}
}

func TestExportTrimFlag(t *testing.T) {
	hit := idOf("assets/sfx", "hit.wav")

	t.Run("trim_cuts_a_wav_and_records_it", func(t *testing.T) {
		home := setupTrim(t, `{"roots": ["~/assets"], "games": "~/games"}`)
		export(t, "demo", hit, "--trim")
		wantExported(t, home, "demo", true)
		export(t, "demo", hit, "--trim")
		wantExported(t, home, "demo", true)
		export(t, "other", hit)
		wantExported(t, home, "other", false)
	})

	t.Run("strip_audio_silence_is_the_default_and_trim=false_overrides_it", func(t *testing.T) {
		home := setupTrim(t, `{"roots": ["~/assets"], "games": "~/games", "strip_audio_silence": true}`)
		export(t, "demo", hit)
		wantExported(t, home, "demo", true)
		export(t, "other", hit, "--trim=false")
		wantExported(t, home, "other", false)
	})
}

func TestServeStripAudioSilence(t *testing.T) {
	bin := buildBurk(t)
	t.Run("settings_round_trip_strip_audio_silence_through_config_json", func(t *testing.T) {
		home, base := settingsServe(t, bin, `{"roots": ["~/assets"], "games": "~/games"}`)
		want := func(body []byte, v bool) {
			t.Helper()
			var doc map[string]any
			if err := json.Unmarshal(body, &doc); err != nil || doc["strip_audio_silence"] != v {
				t.Errorf("%s, want strip_audio_silence %v", body, v)
			}
		}
		_, body := apiDo(t, base, http.MethodGet, "/api/settings", "")
		want(body, false)
		_, body = apiDo(t, base, http.MethodPut, "/api/settings", `{"roots": ["~/assets"], "games": "~/games", "strip_audio_silence": true}`)
		want(body, true)
		want([]byte(readFile(t, configPath(home))), true)
		_, body = apiDo(t, base, http.MethodGet, "/api/settings", "")
		want(body, true)
	})
}
