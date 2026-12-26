// Package conf reads and writes the owner's files in ~/.config/burk. It is
// handed absolute paths and never reads the environment.
package conf

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"burk/domain/model"
)

// Config is config.json as written, before cmd resolves its paths.
type Config struct {
	Roots []string `json:"roots"`
	Games string   `json:"games"`
	Theme string   `json:"theme,omitempty"` // "", system, dark or light
	// StripAudioSilence makes export trim audio unless told otherwise.
	StripAudioSilence bool `json:"strip_audio_silence,omitempty"`
	// HideDotfiles leaves dotfiles and dot-directories out of the index.
	HideDotfiles bool `json:"hide_dotfiles"`
	AudioTrimDB  int  `json:"audio_trim_db,omitempty"`
}

// ReadConfig reads the config.json at path. a missing file wraps
// fs.ErrNotExist.
func ReadConfig(path string) (Config, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return Config{}, fmt.Errorf("read config: %w", err)
	}
	c := Config{HideDotfiles: true, AudioTrimDB: model.DefaultAudioTrimDB}
	if err := json.Unmarshal(data, &c); err != nil {
		return Config{}, fmt.Errorf("read config %s: %w", path, err)
	}
	if err := model.CheckAudioTrimDB(c.AudioTrimDB); err != nil {
		return Config{}, fmt.Errorf("read config %s: %w", path, err)
	}
	return c, nil
}

// WriteConfig writes c as the config.json at path.
func WriteConfig(path string, c Config) error {
	if c.AudioTrimDB == 0 {
		c.AudioTrimDB = model.DefaultAudioTrimDB
	}
	if err := model.CheckAudioTrimDB(c.AudioTrimDB); err != nil {
		return fmt.Errorf("write config: %w", err)
	}
	switch c.Theme {
	case "", "system", "dark", "light":
	default:
		return fmt.Errorf("write config: unknown theme %q", c.Theme)
	}
	if c.Roots == nil {
		c.Roots = []string{}
	}
	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return fmt.Errorf("encode config: %w", err)
	}
	if resolved, err := filepath.EvalSymlinks(path); err == nil {
		path = resolved
	} else if !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("resolve config %s: %w", path, err)
	} else if info, statErr := os.Lstat(path); statErr == nil && info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("resolve config %s: %w", path, err)
	}
	mode := fs.FileMode(0o600)
	if info, err := os.Stat(path); err == nil {
		mode = info.Mode().Perm()
	} else if !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("stat config %s: %w", path, err)
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("create config folder %s: %w", dir, err)
	}
	f, err := os.CreateTemp(dir, ".config-*")
	if err != nil {
		return fmt.Errorf("create temporary config in %s: %w", dir, err)
	}
	defer os.Remove(f.Name())
	if err := f.Chmod(mode); err != nil {
		f.Close()
		return fmt.Errorf("set config mode %s: %w", path, err)
	}
	if _, err := f.Write(append(data, '\n')); err != nil {
		f.Close()
		return fmt.Errorf("write config %s: %w", path, err)
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return fmt.Errorf("sync config %s: %w", path, err)
	}
	if err := f.Close(); err != nil {
		return fmt.Errorf("close config %s: %w", path, err)
	}
	if err := os.Rename(f.Name(), path); err != nil {
		return fmt.Errorf("replace config %s: %w", path, err)
	}
	return nil
}
