package thumb

import (
	"bytes"
	"errors"
	"fmt"
	"image/png"
	"io/fs"
	"os"
	"path/filepath"

	"burk/domain/model"
	"burk/domain/port"
)

var _ port.KeptThumbs = (*Cache)(nil)

// Kept is port.KeptThumbs.Kept.
func (c *Cache) Kept(key string) ([]byte, bool, error) {
	file := filepath.Join(c.dir, key+".png")
	data, err := os.ReadFile(file)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return nil, false, nil
	case err != nil:
		return nil, false, fmt.Errorf("read thumbnail %s: %w", file, err)
	}
	return data, bytes.HasPrefix(data, pngSignature), nil
}

// Keep is port.KeptThumbs.Keep: the png is decoded whole, within MaxBytes,
// so a cut off one is never kept.
func (c *Cache) Keep(key string, data []byte) error {
	c.clearing.RLock()
	defer c.clearing.RUnlock()
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return fmt.Errorf("%w: %w", model.ErrBadThumb, err)
	}
	if int64(cfg.Width)*int64(cfg.Height)*bytesPerPixel(cfg.ColorModel) > MaxBytes {
		return fmt.Errorf("%w: %d×%d is over %d MB to decode", model.ErrBadThumb, cfg.Width, cfg.Height, MaxBytes>>20)
	}
	if _, err := png.Decode(bytes.NewReader(data)); err != nil {
		return fmt.Errorf("%w: %w", model.ErrBadThumb, err)
	}
	unlock := c.lock(key)
	defer unlock()
	return keep(c.dir, filepath.Join(c.dir, key+".png"), data)
}
