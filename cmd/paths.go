package cmd

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"burk/adapter/conf"
)

// inConfigDir is name in burk's config folder.
func inConfigDir(name string) (string, error) {
	return xdgPath("XDG_CONFIG_HOME", ".config", name)
}

// inCacheDir is name in burk's cache folder.
func inCacheDir(name string) (string, error) {
	return xdgPath("XDG_CACHE_HOME", ".cache", name)
}

// xdgPath is name in the burk folder under $env, or under ~/def when env is
// unset or empty. The same on every OS, so not os.UserConfigDir or
// os.UserCacheDir.
func xdgPath(env, def, name string) (string, error) {
	dir := os.Getenv(env)
	if dir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", fmt.Errorf("find the home folder: %w", err)
		}
		dir = filepath.Join(home, def)
	}
	return filepath.Join(dir, "burk", name), nil
}

// configFile is where burk reads config.json: ~/.config/burk, or under
// $XDG_CONFIG_HOME when it is set.
func configFile() (string, error) {
	return inConfigDir("config.json")
}

// licencesJSONPath is where burk keeps the owner's licence confirmations,
// next to config.json, out of the cache (decisions/0002).
func licencesJSONPath() (string, error) {
	return inConfigDir("licences.json")
}

// tagsJSONPath is where burk keeps the owner's tags, next to config.json,
// out of the cache (decisions/0011).
func tagsJSONPath() (string, error) {
	return inConfigDir("tags.json")
}

// shortlistsJSONPath is where burk keeps the owner's shortlists, next to
// config.json, out of the cache (decisions/0002).
func shortlistsJSONPath() (string, error) {
	return inConfigDir("shortlists.json")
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

// indexFile is where burk keeps the index of roots: index-<hash>.db in
// ~/.cache/burk, or under $XDG_CACHE_HOME when it is set. one set of roots
// has one file, however it is ordered or spelled.
func indexFile(roots ...string) (string, error) {
	set := make([]string, len(roots))
	for i, r := range roots {
		abs, err := filepath.Abs(r)
		if err != nil {
			return "", fmt.Errorf("resolve root %s: %w", r, err)
		}
		set[i] = abs
	}
	slices.Sort(set)
	sum := sha256.Sum256([]byte(strings.Join(slices.Compact(set), "\x00")))
	return inCacheDir(fmt.Sprintf("index-%x.db", sum[:8]))
}

// thumbsDir is where burk keeps its thumbnails: ~/.cache/burk/thumbs, or
// under $XDG_CACHE_HOME when it is set.
func thumbsDir() (string, error) {
	return inCacheDir("thumbs")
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
