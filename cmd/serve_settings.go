package cmd

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"burk/adapter/conf"
	httpview "burk/view/http"
)

type settingsFile string

func (p settingsFile) Read() (httpview.Settings, error) {
	c, err := conf.ReadConfig(string(p))
	if errors.Is(err, fs.ErrNotExist) {
		return httpview.Settings{}, nil
	}
	return httpview.Settings{Roots: c.Roots, Games: c.Games, Theme: c.Theme}, err
}
func (p settingsFile) Write(s httpview.Settings) error {
	return conf.WriteConfig(string(p), conf.Config{Roots: s.Roots, Games: s.Games, Theme: s.Theme})
}
func clearThumbnails(dir string) (int, error) {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("read thumbnails %s: %w", dir, err)
	}
	n := 0
	for _, entry := range entries {
		if !entry.Type().IsRegular() {
			continue
		}
		if err := os.Remove(filepath.Join(dir, entry.Name())); err != nil {
			return n, fmt.Errorf("clear thumbnail %s: %w", entry.Name(), err)
		}
		n++
	}
	return n, nil
}
