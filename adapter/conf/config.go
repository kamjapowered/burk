// Package conf reads and writes the owner's files in ~/.config/burk. It is
// handed absolute paths and never reads the environment.
package conf

import (
	"encoding/json"
	"fmt"
	"os"
)

// Config is config.json as written, before cmd resolves its paths.
type Config struct {
	Roots []string `json:"roots"`
	Games string   `json:"games"`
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
