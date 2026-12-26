package cmd

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"burk/testkit"
)

func setupRoomTone(t *testing.T, config string) string {
	t.Helper()
	home := setupTrim(t, config)
	testkit.WriteFiles(t, filepath.Join(home, "assets", "sfx"), testkit.File{Path: "room.wav", Data: testkit.RoomToneWAV()})
	return home
}

func TestExportTrimDB(t *testing.T) {
	for _, c := range []struct {
		name, config, flag string
		frames             int
	}{
		{"default", "", "", 24040},
		{"saved", `,"audio_trim_db":-36`, "", 16040},
		{"override", `,"audio_trim_db":-36`, "--trim-db=-50", 32000},
		{"minus30", "", "--trim-db=-30", 8040},
		{"minus40", `,"audio_trim_db":-50`, "--trim-db=-40", 24040},
		{"minus36", "", "--trim-db=-36", 16040},
	} {
		t.Run(c.name, func(t *testing.T) {
			home := setupRoomTone(t, `{"roots":["~/assets"],"games":"~/games"`+c.config+`}`)
			args := []string{"export", "demo", idOf("assets/sfx", "room.wav"), "--trim"}
			if c.flag != "" {
				args = append(args, c.flag)
			}
			if _, stderr, err := runBoth(t, args...); err != nil {
				t.Fatalf("export: %v: %s", err, stderr)
			}
			got := len(readFile(t, filepath.Join(home, "games", "demo", "assets", "audio", "room.wav")))
			if want := 44 + 2*c.frames; got != want {
				t.Errorf("exported %d bytes, want %d", got, want)
			}
		})
	}
	t.Run("invalid", func(t *testing.T) {
		home := setupRoomTone(t, `{"roots":["~/assets"],"games":"~/games"}`)
		for _, db := range []int{-35, 0, 1} {
			_, _, err := runBoth(t, "export", "demo", idOf("assets/sfx", "room.wav"), "--trim", fmt.Sprintf("--trim-db=%d", db))
			if err == nil {
				t.Errorf("export accepted %d dB", db)
			}
		}
		if _, err := os.Stat(filepath.Join(home, "games", "demo", "assets", "audio", "room.wav")); !os.IsNotExist(err) {
			t.Errorf("invalid export wrote a file: %v", err)
		}
	})
}

func TestServeAudioTrimDB(t *testing.T) {
	bin := buildBurk(t)
	home := setupRoomTone(t, `{"roots":["~/assets"],"games":"~/games"}`)
	base := startServe(t, bin, filepath.Join(home, "assets"))
	checkSettings := func(db int) {
		t.Helper()
		status, body := apiDo(t, base, http.MethodGet, "/api/settings", "")
		if status != 200 || !strings.Contains(string(body), fmt.Sprintf(`"audio_trim_db":%d`, db)) {
			t.Errorf("GET settings %d: %s, want %d dB", status, body, db)
		}
	}
	checkSettings(-40)
	id := idOf("assets/sfx", "room.wav")
	for _, c := range []struct{ db, frames int }{{-50, 32000}, {-40, 24040}, {-36, 16040}, {-30, 8040}} {
		db := c.db
		status, body := apiDo(t, base, http.MethodPut, "/api/settings", fmt.Sprintf(`{"roots":["~/assets"],"games":"~/games","hide_dotfiles":true,"audio_trim_db":%d}`, db))
		if status != 200 || !strings.Contains(string(body), fmt.Sprintf(`"audio_trim_db":%d`, db)) {
			t.Errorf("PUT settings %d: %s, want %d dB", status, body, db)
		}
		checkSettings(db)
		if got := fileSettings(t, configPath(home)); got.AudioTrimDB != db {
			t.Errorf("config.json: %+v, want %d dB", got, db)
		}
		status, body = apiDo(t, base, http.MethodGet, "/raw/"+id+"?trim=1", "")
		if want := 44 + 2*c.frames; status != 200 || len(body) != want {
			t.Errorf("raw after saving %d dB: status %d, %d bytes, want 200 and %d", db, status, len(body), want)
		}
	}
	before := readFile(t, configPath(home))
	for _, value := range []string{"-35", "0", "1", "-40.5", `"-40"`} {
		status, body := apiDo(t, base, http.MethodPut, "/api/settings", `{"roots":["~/assets"],"games":"~/games","audio_trim_db":`+value+`}`)
		if status != 400 {
			t.Errorf("PUT %s: %d %s, want 400", value, status, body)
		}
	}
	if after := readFile(t, configPath(home)); after != before {
		t.Error("invalid settings changed config.json")
	}
	checkSettings(-30)

	for _, c := range []struct {
		query  string
		frames int
	}{
		{"?trim=1", 8040}, {"?trim=1&db=-50", 32000}, {"?trim=1&db=-36", 16040}, {"?trim=1&db=-40", 24040}, {"?trim=1&db=-30", 8040}, {"?trim=1&db=-50", 32000}, {"", 32000},
	} {
		status, body := apiDo(t, base, http.MethodGet, "/raw/"+id+c.query, "")
		if want := 44 + 2*c.frames; status != 200 || len(body) != want {
			t.Errorf("raw%s: status %d, %d bytes, want 200 and %d", c.query, status, len(body), want)
		}
	}
	for _, db := range []string{"-35", "0", "-40.5", "bad", ""} {
		status, _ := apiDo(t, base, http.MethodGet, "/raw/"+id+"?trim=1&db="+db, "")
		if status != 400 {
			t.Errorf("raw db=%q: status %d, want 400", db, status)
		}
	}
	for _, c := range []struct {
		game, field string
		frames      int
	}{
		{"demo", `,"trim_db":-36`, 16040}, {"other", "", 8040},
	} {
		body := fmt.Sprintf(`{"game":%q,"items":[{"id":%q}],"trim":true%s}`, c.game, id, c.field)
		status, answer := apiDo(t, base, http.MethodPost, "/api/export", body)
		if status != 200 {
			t.Errorf("export %s: %d %s", c.game, status, answer)
			continue
		}
		if got := len(readFile(t, filepath.Join(home, "games", c.game, "assets", "audio", "room.wav"))); got != 44+2*c.frames {
			t.Errorf("export %s: %d bytes, want %d", c.game, got, 44+2*c.frames)
		}
	}
	for _, value := range []string{"-35", "0", "-40.5", `"-40"`} {
		status, body := apiDo(t, base, http.MethodPost, "/api/export", fmt.Sprintf(`{"game":"demo","items":[{"id":%q}],"trim":true,"trim_db":%s}`, id, value))
		if status != 400 {
			t.Errorf("export trim_db=%s: %d %s, want 400", value, status, body)
		}
	}
}
