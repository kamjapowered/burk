package cmd

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"testing"
	"time"

	"burk/testkit"
)

type settingsDoc struct {
	Roots        []string `json:"roots"`
	Games        string   `json:"games"`
	Theme        string   `json:"theme"`
	HideDotfiles bool     `json:"hide_dotfiles"`
	AudioTrimDB  int      `json:"audio_trim_db"`
}

// settingsOf fails unless the answer is a 200 settings document.
func settingsOf(t *testing.T, status int, body []byte) settingsDoc {
	t.Helper()
	if status != http.StatusOK {
		t.Fatalf("status %d, want 200: %s", status, body)
	}
	var s settingsDoc
	if err := json.Unmarshal(body, &s); err != nil || s.Roots == nil {
		t.Fatalf("%s is no settings document with a roots list: %v", body, err)
	}
	return s
}

func getSettings(t *testing.T, base string) settingsDoc {
	t.Helper()
	status, body := apiDo(t, base, http.MethodGet, "/api/settings", "")
	return settingsOf(t, status, body)
}

func putSettings(t *testing.T, base, body string) settingsDoc {
	t.Helper()
	status, answer := apiDo(t, base, http.MethodPut, "/api/settings", body)
	return settingsOf(t, status, answer)
}

// fileSettings is config.json as it is on disk at path.
func fileSettings(t *testing.T, path string) settingsDoc {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var s settingsDoc
	if err := json.Unmarshal(data, &s); err != nil {
		t.Fatalf("%s: %v: %s", path, err, data)
	}
	return s
}

// settingsServe is a burk serve on an empty root in a temp home, config
// written first unless "".
func settingsServe(t *testing.T, bin, config string) (home, base string) {
	t.Helper()
	home = isolate(t)
	root := filepath.Join(home, "assets")
	testkit.WriteFiles(t, root, testkit.File{Path: "readme.txt", Data: []byte("abc")})
	if config != "" {
		writeConfig(t, home, config)
	}
	return home, startServe(t, bin, root)
}

// TestServeSettings is GET and PUT /api/settings on the running binary.
func TestServeSettings(t *testing.T) {
	bin := buildBurk(t)
	const config = `{"roots": ["~/assets", "/srv/sorted"], "games": "~/games"}`

	t.Run("get_answers_config_json_as_written_with_theme_system_by_default", func(t *testing.T) {
		_, base := settingsServe(t, bin, config)
		want := settingsDoc{Roots: []string{"~/assets", "/srv/sorted"}, Games: "~/games", Theme: "system", HideDotfiles: true, AudioTrimDB: -40}
		if got := getSettings(t, base); !reflect.DeepEqual(got, want) {
			t.Errorf("GET /api/settings = %+v, want %+v", got, want)
		}
	})

	t.Run("with_no_config_json_the_settings_are_empty_and_a_save_creates_it", func(t *testing.T) {
		home, base := settingsServe(t, bin, "")
		want := settingsDoc{Roots: []string{}, Games: "", Theme: "system", HideDotfiles: true, AudioTrimDB: -40}
		if got := getSettings(t, base); !reflect.DeepEqual(got, want) {
			t.Errorf("GET /api/settings = %+v, want %+v", got, want)
		}
		putSettings(t, base, `{"roots": ["~/assets"], "games": "~/games", "theme": "dark", "hide_dotfiles": true, "audio_trim_db": -40}`)
		saved := settingsDoc{Roots: []string{"~/assets"}, Games: "~/games", Theme: "dark", HideDotfiles: true, AudioTrimDB: -40}
		if got := fileSettings(t, configPath(home)); !reflect.DeepEqual(got, saved) {
			t.Errorf("config.json = %+v, want %+v", got, saved)
		}
	})

	t.Run("put_writes_config_json_and_answers_what_it_saved", func(t *testing.T) {
		home, base := settingsServe(t, bin, config)
		want := settingsDoc{Roots: []string{"~/assets", "~/more"}, Games: "~/elsewhere", Theme: "light", HideDotfiles: true, AudioTrimDB: -40}
		got := putSettings(t, base, `{"roots": ["~/assets", "~/more"], "games": "~/elsewhere", "theme": "light", "hide_dotfiles": true, "audio_trim_db": -40}`)
		if !reflect.DeepEqual(got, want) {
			t.Errorf("PUT answered %+v, want %+v", got, want)
		}
		if file := fileSettings(t, configPath(home)); !reflect.DeepEqual(file, want) {
			t.Errorf("config.json = %+v, want %+v", file, want)
		}
		if again := getSettings(t, base); !reflect.DeepEqual(again, want) {
			t.Errorf("GET after PUT = %+v, want %+v", again, want)
		}
	})

	t.Run("an_omitted_or_empty_theme_is_system", func(t *testing.T) {
		_, base := settingsServe(t, bin, config)
		for _, body := range []string{`{"roots": [], "games": ""}`, `{"roots": [], "games": "", "theme": ""}`} {
			if got := putSettings(t, base, body); got.Theme != "system" {
				t.Errorf("PUT %s: theme %q, want system", body, got.Theme)
			}
		}
	})

	t.Run("a_bad_body_is_a_400_and_config_json_is_left_as_it_was", func(t *testing.T) {
		home, base := settingsServe(t, bin, config)
		for _, body := range []string{`{"roots": [], "games": "", "theme": "sepia"}`, `{"roots": `, `{"roots": "~/a"}`} {
			status, answer := apiDo(t, base, http.MethodPut, "/api/settings", body)
			var e struct {
				Error string `json:"error"`
			}
			if status != http.StatusBadRequest || json.Unmarshal(answer, &e) != nil || e.Error == "" {
				t.Errorf("PUT %s: status %d: %s, want a 400 json error", body, status, answer)
			}
		}
		if data, _ := os.ReadFile(configPath(home)); string(data) != config {
			t.Errorf("config.json = %s, want it untouched", data)
		}
	})

	t.Run("without_xdg_config_home_the_save_lands_under_home", func(t *testing.T) {
		home := isolate(t)
		t.Setenv("XDG_CONFIG_HOME", "")
		root := filepath.Join(home, "assets")
		testkit.WriteFiles(t, root, testkit.File{Path: "readme.txt", Data: []byte("abc")})
		base := startServe(t, bin, root)
		putSettings(t, base, `{"roots": ["~/assets"], "games": "~/games"}`)
		if got := fileSettings(t, filepath.Join(home, ".config", "burk", "config.json")); got.Games != "~/games" {
			t.Errorf("~/.config/burk/config.json = %+v", got)
		}
	})
}

// crcOf is the crc32 /api/search answers for the one hit of words.
func crcOf(t *testing.T, base, words string) string {
	t.Helper()
	status, body := apiDo(t, base, http.MethodGet, "/api/search?q="+words, "")
	var page struct {
		Hits []struct {
			CRC32 string `json:"crc32"`
		} `json:"hits"`
	}
	if status != http.StatusOK || json.Unmarshal(body, &page) != nil || len(page.Hits) != 1 {
		t.Fatalf("search %s: status %d: %s, want one hit", words, status, body)
	}
	return page.Hits[0].CRC32
}

// TestServeCacheRebuild is POST /api/cache/rebuild. a file changed with its
// size and mtime kept is invisible to the incremental refresh, so only a full
// re-scan sees it.
func TestServeCacheRebuild(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := filepath.Join(home, "assets")
	testkit.WriteFiles(t, filepath.Join(root, "notes"),
		testkit.File{Path: "lantern.txt", Data: []byte("aaaa")},
		testkit.File{Path: "other.txt", Data: []byte("b")})
	file := filepath.Join(root, "notes", "lantern.txt")
	stamp := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	rewrite := func(data string) {
		if err := os.WriteFile(file, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(file, stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	rewrite("aaaa")
	base := startServe(t, bin, root)
	before := crcOf(t, base, "lantern")
	rewrite("zzzz")
	if got := crcOf(t, base, "lantern"); got != before {
		t.Fatalf("the incremental refresh saw the change (%s to %s): the fixture proves nothing", before, got)
	}

	status, body := apiDo(t, base, http.MethodPost, "/api/cache/rebuild", "{}")
	var counts map[string]int
	if status != http.StatusOK || json.Unmarshal(body, &counts) != nil {
		t.Fatalf("POST /api/cache/rebuild: status %d: %s, want 200 with counts", status, body)
	}
	if want := map[string]int{"packs": 1, "assets": 2}; !reflect.DeepEqual(counts, want) {
		t.Errorf("counts %v, want %v", counts, want)
	}
	if got := crcOf(t, base, "lantern"); got == before {
		t.Errorf("after the rebuild the crc32 is still %s: not a full re-scan", got)
	}
}

// TestServeClearThumbs is POST /api/cache/thumbs/clear.
func TestServeClearThumbs(t *testing.T) {
	bin := buildBurk(t)
	home, base := settingsServe(t, bin, "")
	cache := filepath.Join(home, ".cache", "burk")
	thumbs := filepath.Join(cache, "thumbs")
	clearThumbs := func(t *testing.T) int {
		t.Helper()
		status, body := apiDo(t, base, http.MethodPost, "/api/cache/thumbs/clear", "{}")
		var doc struct {
			Removed *int `json:"removed"`
		}
		if status != http.StatusOK || json.Unmarshal(body, &doc) != nil || doc.Removed == nil {
			t.Fatalf("POST /api/cache/thumbs/clear: status %d: %s, want 200 with removed", status, body)
		}
		return *doc.Removed
	}
	names := func(dir string) []string {
		entries, err := os.ReadDir(dir)
		if err != nil && !os.IsNotExist(err) {
			t.Fatal(err)
		}
		var out []string
		for _, e := range entries {
			out = append(out, e.Name())
		}
		return out
	}

	t.Run("with_no_thumbs_folder_nothing_is_removed", func(t *testing.T) {
		if n := clearThumbs(t); n != 0 {
			t.Errorf("removed %d, want 0", n)
		}
	})

	t.Run("the_thumbnails_are_removed_and_counted_and_the_index_stays", func(t *testing.T) {
		testkit.WriteFiles(t, thumbs,
			testkit.File{Path: "0000000a-1.png", Data: []byte("a")},
			testkit.File{Path: "0000000b-2.png", Data: []byte("b")},
			testkit.File{Path: "0000000c-3.png", Data: []byte("c")})
		kept := slices.DeleteFunc(names(cache), func(n string) bool { return n == "thumbs" })
		if len(kept) == 0 {
			t.Fatalf("no index in %s", cache)
		}
		if n := clearThumbs(t); n != 3 {
			t.Errorf("removed %d, want 3", n)
		}
		if left := names(thumbs); len(left) != 0 {
			t.Errorf("thumbs left: %q", left)
		}
		for _, n := range kept {
			if !slices.Contains(names(cache), n) {
				t.Errorf("%s was removed from the cache folder", n)
			}
		}
		if n := clearThumbs(t); n != 0 {
			t.Errorf("a second clear removed %d, want 0", n)
		}
	})
}
