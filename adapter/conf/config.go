// Package conf reads and writes the owner's files in ~/.config/burk. It is
// handed absolute paths and never reads the environment.
package conf

import "errors"

// Config is config.json as written, before cmd resolves its paths.
type Config struct {
	Roots []string `json:"roots"`
	Games string   `json:"games"`
}

// ReadConfig reads the config.json at path.
func ReadConfig(path string) (Config, error) {
	return Config{}, errors.New("todo")
}
