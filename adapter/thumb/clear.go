package thumb

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// Clear removes cached pngs after in-flight writers finish.
func (c *Cache) Clear() (int, error) {
	c.clearing.Lock()
	defer c.clearing.Unlock()
	entries, err := os.ReadDir(c.dir)
	if errors.Is(err, fs.ErrNotExist) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("read thumbnails %s: %w", c.dir, err)
	}
	n := 0
	for _, entry := range entries {
		if !entry.Type().IsRegular() || !strings.HasSuffix(entry.Name(), ".png") {
			continue
		}
		if err := os.Remove(filepath.Join(c.dir, entry.Name())); err != nil {
			return n, fmt.Errorf("clear thumbnail %s: %w", entry.Name(), err)
		}
		n++
	}
	return n, nil
}
