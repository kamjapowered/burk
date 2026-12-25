// Package thumb makes thumbnails: images decoded with the stdlib, scaled
// nearest-neighbour, kept as png files in the thumb cache. It is the only
// package besides probe that imports image decoders; it must not import
// net/http, database/sql or archive/zip.
package thumb

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"

	"burk/domain/model"
	"burk/domain/port"
)

// MaxBytes is the most memory an image's header may declare its decode to
// hold: a decode holds the whole image, pixels × bytes a pixel of its colour
// model (bytesPerPixel), so a 16-bit rgba image costs twice an 8-bit one.
const MaxBytes = 256 << 20

// MaxPixels is the most pixels of an 8-bit rgba image, 4 bytes each, that
// fit MaxBytes: 64 megapixels. a 16-bit one fits half as many, a paletted
// one four times as many.
const MaxPixels = MaxBytes / 4

// Cache is the thumb cache: the thumbnail of key is <dir>/<key>.png.
type Cache struct {
	dir string
	// mu guards keys, the locks of the keys being thumbed now: one thumb
	// of a key at a time, so first requests at once decode it once.
	mu       sync.Mutex
	keys     map[string]*keyLock
	clearing sync.RWMutex
}

// keyLock is the lock of one key, and how many thumbs hold or wait for it.
type keyLock struct {
	sync.Mutex
	users int
}

var _ port.Thumbs = (*Cache)(nil)

// New returns the thumb cache in dir, created on the first thumbnail.
func New(dir string) *Cache {
	return &Cache{dir: dir, keys: map[string]*keyLock{}}
}

// Thumb is port.Thumbs.Thumb: a destination pixel (x, y) of a dw×dh
// thumbnail of a sw×sh image takes the source pixel at the centre's
// nearest, ((2x+1)·sw/(2·dw), (2y+1)·sh/(2·dh)) in whole numbers; the longer
// side becomes model.ThumbSide and the shorter keeps the aspect, rounded,
// at least 1.
func (c *Cache) Thumb(key, name string, open func() (io.ReadCloser, error)) ([]byte, error) {
	c.clearing.RLock()
	defer c.clearing.RUnlock()
	unlock := c.lock(key)
	defer unlock()
	file := filepath.Join(c.dir, key+".png")
	kept, err := os.ReadFile(file)
	if err == nil && bytes.HasPrefix(kept, pngSignature) {
		return kept, nil
	}
	// a file that is no png, empty or cut off before its signature, is made
	// again; a missing one is made the first time.
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("read thumbnail %s: %w", file, err)
	}
	data, err := readSource(name, open)
	if err != nil {
		return nil, err
	}
	out, err := makeThumb(name, data)
	if err != nil {
		return nil, err
	}
	if err := keep(c.dir, file, out); err != nil {
		return nil, err
	}
	return out, nil
}

// lock takes key's lock and returns what releases it.
func (c *Cache) lock(key string) func() {
	c.mu.Lock()
	l := c.keys[key]
	if l == nil {
		l = &keyLock{}
		c.keys[key] = l
	}
	l.users++
	c.mu.Unlock()
	l.Lock()
	return func() {
		l.Unlock()
		c.mu.Lock()
		if l.users--; l.users == 0 {
			delete(c.keys, key)
		}
		c.mu.Unlock()
	}
}

// readSource reads the whole image open returns: the header is read twice,
// once to check its size and once to decode.
func readSource(name string, open func() (io.ReadCloser, error)) ([]byte, error) {
	src, err := open()
	if err != nil {
		return nil, fmt.Errorf("open %s: %w", name, err)
	}
	data, err := io.ReadAll(src)
	if cerr := src.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", name, err)
	}
	return data, nil
}

// pngSignature opens every png file.
var pngSignature = []byte("\x89PNG\r\n\x1a\n")

// codec is how one format's header and image are decoded.
type codec struct {
	config func(io.Reader) (image.Config, error)
	decode func(io.Reader) (image.Image, error)
}

// codecs are the formats the stdlib decodes, by extension. a gif is its
// first frame.
var codecs = map[string]codec{
	".png":  {png.DecodeConfig, png.Decode},
	".jpg":  {jpeg.DecodeConfig, jpeg.Decode},
	".jpeg": {jpeg.DecodeConfig, jpeg.Decode},
	".gif":  {gif.DecodeConfig, gif.Decode},
}

// makeThumb decodes data, the image called name, refusing a header of more
// than MaxPixels before decoding, and returns its thumbnail as a png.
func makeThumb(name string, data []byte) ([]byte, error) {
	cd, ok := codecs[strings.ToLower(path.Ext(name))]
	if !ok {
		return nil, fmt.Errorf("%w: %s: not a format burk decodes", model.ErrNoThumb, name)
	}
	cfg, err := cd.config(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("%w: decode %s: %w", model.ErrNoThumb, name, err)
	}
	if cfg.Width <= 0 || cfg.Height <= 0 {
		return nil, fmt.Errorf("%w: %s is %d×%d", model.ErrNoThumb, name, cfg.Width, cfg.Height)
	}
	if need := int64(cfg.Width) * int64(cfg.Height) * bytesPerPixel(cfg.ColorModel); need > MaxBytes {
		return nil, fmt.Errorf("%w: %s is %d×%d, %d MB to decode, over %d MB", model.ErrNoThumb, name, cfg.Width, cfg.Height, need>>20, MaxBytes>>20)
	}
	img, err := cd.decode(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("%w: decode %s: %w", model.ErrNoThumb, name, err)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, scale(img)); err != nil {
		return nil, fmt.Errorf("encode the thumbnail of %s: %w", name, err)
	}
	return buf.Bytes(), nil
}

// bytesPerPixel is what a decoded pixel of colour model m holds: 8 for
// 16-bit rgba, and 8 for a model it does not know, to be safe.
func bytesPerPixel(m color.Model) int64 {
	if _, ok := m.(color.Palette); ok {
		return 1
	}
	switch m {
	case color.GrayModel, color.AlphaModel:
		return 1
	case color.Gray16Model, color.Alpha16Model:
		return 2
	case color.YCbCrModel:
		return 3
	case color.RGBAModel, color.NRGBAModel, color.CMYKModel:
		return 4
	}
	return 8
}

// fit is a sw×sh image's thumbnail size: the longer side model.ThumbSide,
// the shorter keeping the aspect, rounded, at least 1. an image within
// model.ThumbSide keeps its size: a thumbnail never enlarges.
func fit(sw, sh int) (int, int) {
	const side = model.ThumbSide
	if sw <= side && sh <= side {
		return sw, sh
	}
	if sw >= sh {
		return side, max(1, (sh*side+sw/2)/sw)
	}
	return max(1, (sw*side+sh/2)/sh), side
}

// scale is img scaled nearest-neighbour to fit model.ThumbSide, its
// transparency kept. a paletted image stays paletted.
func scale(img image.Image) image.Image {
	b := img.Bounds()
	sw, sh := b.Dx(), b.Dy()
	dw, dh := fit(sw, sh)
	sx := make([]int, dw)
	for x := range dw {
		sx[x] = b.Min.X + (2*x+1)*sw/(2*dw)
	}
	rect := image.Rect(0, 0, dw, dh)
	if p, ok := img.(*image.Paletted); ok {
		dst := image.NewPaletted(rect, p.Palette)
		for y := range dh {
			row := b.Min.Y + (2*y+1)*sh/(2*dh)
			for x := range dw {
				dst.Pix[y*dst.Stride+x] = p.ColorIndexAt(sx[x], row)
			}
		}
		return dst
	}
	dst := image.NewNRGBA(rect)
	for y := range dh {
		row := b.Min.Y + (2*y+1)*sh/(2*dh)
		for x := range dw {
			c := color.NRGBAModel.Convert(img.At(sx[x], row)).(color.NRGBA)
			i := y*dst.Stride + 4*x
			dst.Pix[i], dst.Pix[i+1], dst.Pix[i+2], dst.Pix[i+3] = c.R, c.G, c.B, c.A
		}
	}
	return dst
}

// keep writes data to file through a temp file in dir, made on the first
// write, and a rename: a thumbnail on disk is always whole.
func keep(dir, file string, data []byte) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("make the thumb cache %s: %w", dir, err)
	}
	tmp, err := os.CreateTemp(dir, ".thumb-*")
	if err != nil {
		return fmt.Errorf("write thumbnail in %s: %w", dir, err)
	}
	_, err = tmp.Write(data)
	if err == nil {
		err = tmp.Sync()
	}
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(tmp.Name(), file)
	}
	if err != nil {
		os.Remove(tmp.Name())
		return fmt.Errorf("write thumbnail %s: %w", file, err)
	}
	return nil
}
