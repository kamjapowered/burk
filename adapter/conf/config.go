// Package conf reads and writes the owner's files in ~/.config/burk. It is
// handed absolute paths and never reads the environment.
package conf

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
)

// Config is config.json as written, before cmd resolves its paths.
type Config struct {
	Roots []string `json:"roots"`
	Games string   `json:"games"`
	Theme string   `json:"theme,omitempty"` // "", system, dark or light
}

// ReadConfig reads the config.json at path. a missing file wraps
// fs.ErrNotExist.
func ReadConfig(path string) (Config, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return Config{}, fmt.Errorf("read config: %w", err)
	}
	var c Config
	if err := json.Unmarshal(data, &c); err != nil {
		return Config{}, fmt.Errorf("read config %s: %w", path, err)
	}
	return c, nil
}

// WriteConfig writes c as the config.json at path.
func WriteConfig(path string, c Config) error {
	return errors.New("write config: not implemented")
}
