package conf

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

func TestConfigHideDotfilesDefaultAndExplicitFalse(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(p, []byte(`{"roots":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	c, err := ReadConfig(p)
	if err != nil || !c.HideDotfiles {
		t.Errorf("omitted hide_dotfiles: %+v, %v, want true", c, err)
	}
	c.HideDotfiles = false
	var doc map[string]any
	if err := json.Unmarshal(written(t, p, c), &doc); err != nil || doc["hide_dotfiles"] != false {
		t.Errorf("written %v, %v, want explicit hide_dotfiles false", doc, err)
	}
	if got, err := ReadConfig(p); err != nil || got.HideDotfiles {
		t.Errorf("read back %+v, %v, want false", got, err)
	}
}

func TestConfigAudioTrimDB(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(p, []byte(`{"roots":[]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if c, err := ReadConfig(p); err != nil || c.AudioTrimDB != -40 {
		t.Errorf("default: %+v, %v, want -40 dB", c, err)
	}
	for _, db := range []int{-50, -40, -36, -30} {
		if err := os.WriteFile(p, []byte(fmt.Sprintf(`{"audio_trim_db":%d}`, db)), 0o600); err != nil {
			t.Fatal(err)
		}
		c, err := ReadConfig(p)
		if err != nil || c.AudioTrimDB != db {
			t.Errorf("read %+v, %v, want %d", c, err, db)
		}
		c.AudioTrimDB = db
		var doc map[string]any
		if err := json.Unmarshal(written(t, p, c), &doc); err != nil || doc["audio_trim_db"] != float64(db) {
			t.Errorf("written %v, %v, want audio_trim_db %d", doc, err, db)
		}
	}
	for _, db := range []int{-51, -35, 0, 1} {
		if err := os.WriteFile(p, []byte(fmt.Sprintf(`{"audio_trim_db":%d}`, db)), 0o600); err != nil {
			t.Fatal(err)
		}
		if _, err := ReadConfig(p); err == nil {
			t.Errorf("ReadConfig accepted %d dB", db)
		}
	}
	if err := WriteConfig(p, Config{AudioTrimDB: -35}); err == nil {
		t.Error("WriteConfig accepted -35 dB")
	}
}
