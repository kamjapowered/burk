// Package thumb makes thumbnails: images decoded with the stdlib, scaled
// nearest-neighbour, kept as png files in the thumb cache. It is the only
// package besides probe that imports image decoders; it must not import
// net/http, database/sql or archive/zip.
package thumb

import (
	"errors"
	"io"

	"burk/domain/port"
)

// MaxPixels is the most pixels an image's header may declare to be decoded:
// a decode holds the whole image in memory, 4 bytes a pixel, so 64
// megapixels is 256 MB.
const MaxPixels = 64 << 20

// Cache is the thumb cache: the thumbnail of key is <dir>/<key>.png.
type Cache struct {
	dir string
}

var _ port.Thumbs = (*Cache)(nil)

// New returns the thumb cache in dir, created on the first thumbnail.
func New(dir string) *Cache {
	return &Cache{dir: dir}
}

// Thumb is port.Thumbs.Thumb: a destination pixel (x, y) of a dw×dh
// thumbnail of a sw×sh image takes the source pixel at the centre's
// nearest, ((2x+1)·sw/(2·dw), (2y+1)·sh/(2·dh)) in whole numbers; the longer
// side becomes model.ThumbSide and the shorter keeps the aspect, rounded,
// at least 1.
func (c *Cache) Thumb(key, name string, open func() (io.ReadCloser, error)) ([]byte, error) {
	return nil, errors.New("todo")
}
