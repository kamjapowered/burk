package conf

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestConfigStripAudioSilence(t *testing.T) {
	t.Run("it_is_false_when_config_json_does_not_say", func(t *testing.T) {
		p := filepath.Join(t.TempDir(), "config.json")
		if err := os.WriteFile(p, []byte(`{"roots": []}`), 0o600); err != nil {
			t.Fatal(err)
		}
		c, err := ReadConfig(p)
		if err != nil || c.StripAudioSilence {
			t.Fatalf("%+v, %v, want false", c, err)
		}
		c.StripAudioSilence = true
		if err := WriteConfig(p, c); err != nil {
			t.Fatal(err)
		}
		data, err := os.ReadFile(p)
		if err != nil || !strings.Contains(string(data), `"strip_audio_silence": true`) {
			t.Errorf("config.json %s, %v, want strip_audio_silence true", data, err)
		}
		if again, err := ReadConfig(p); err != nil || !again.StripAudioSilence {
			t.Errorf("read back %+v, %v, want true", again, err)
		}
	})
}
