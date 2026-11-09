package cmd

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"burk/adapter/conf"
)

// configFile is where burk reads config.json: ~/.config/burk, or under
// $XDG_CONFIG_HOME when it is set.
func configFile() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("find the config folder: %w", err)
	}
	return filepath.Join(dir, "burk", "config.json"), nil
}

// licencesJSONPath is where burk keeps the owner's licence confirmations,
// next to config.json, out of the cache (decisions/0002).
func licencesJSONPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("find the config folder: %w", err)
	}
	return filepath.Join(dir, "burk", "licences.json"), nil
}

// tagsJSONPath is where burk keeps the owner's tags, next to config.json,
// out of the cache (decisions/0011).
func tagsJSONPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("find the config folder: %w", err)
	}
	return filepath.Join(dir, "burk", "tags.json"), nil
}

// rootPaths returns the roots to scan, absolute: the --root flag when given,
// else the roots in config.json.
func rootPaths(flagRoot string) ([]string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil, fmt.Errorf("find the home folder: %w", err)
	}
	paths := []string{flagRoot}
	if flagRoot == "" {
		cfg, err := readConfig()
		if err != nil {
			return nil, err
		}
		paths = cfg.Roots
	}
	abs := make([]string, 0, len(paths))
	for _, p := range paths {
		a, err := filepath.Abs(expandHome(p, home))
		if err != nil {
			return nil, fmt.Errorf("resolve root %s: %w", p, err)
		}
		abs = append(abs, a)
	}
	return abs, nil
}

// readConfig reads config.json, and says how to write one when it is missing.
func readConfig() (conf.Config, error) {
	path, err := configFile()
	if err != nil {
		return conf.Config{}, err
	}
	cfg, err := conf.ReadConfig(path)
	if errors.Is(err, fs.ErrNotExist) {
		return conf.Config{}, fmt.Errorf("no config at %s: write one like\n"+
			`  {"roots": ["~/assets"], "games": "~/games"}`+
			"\nor pass --root <path>", path)
	}
	return cfg, err
}

// expandHome replaces a leading ~ in path with home.
func expandHome(path, home string) string {
	if path == "~" {
		return home
	}
	if rest, ok := strings.CutPrefix(path, "~/"); ok {
		return filepath.Join(home, rest)
	}
	return path
}

// indexFile is where burk keeps its index: ~/.cache/burk, or under
// $XDG_CACHE_HOME when it is set.
func indexFile() (string, error) {
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", fmt.Errorf("find the cache folder: %w", err)
	}
	return filepath.Join(dir, "burk", "index.db"), nil
}

// thumbsDir is where burk keeps its thumbnails: ~/.cache/burk/thumbs, or
// under $XDG_CACHE_HOME when it is set.
func thumbsDir() (string, error) {
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", fmt.Errorf("find the cache folder: %w", err)
	}
	return filepath.Join(dir, "burk", "thumbs"), nil
}

// gamesPath returns the games folder export writes into, absolute: games in
// config.json.
func gamesPath() (string, error) {
	cfg, err := readConfig()
	if err != nil {
		return "", err
	}
	if cfg.Games == "" {
		return "", errors.New(`config.json has no games folder: add "games": "~/games"`)
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("find the home folder: %w", err)
	}
	abs, err := filepath.Abs(expandHome(cfg.Games, home))
	if err != nil {
		return "", fmt.Errorf("resolve games %s: %w", cfg.Games, err)
	}
	return abs, nil
}
