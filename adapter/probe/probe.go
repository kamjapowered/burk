// Package probe reads an image's size, a sound's length, the text of its
// tags and a 3d model's scene from their headers, framing or records, hand-written from the formats' specs,
// stdlib only. It is the only package besides adapter/thumb that imports
// image decoders.
package probe

import (
	"errors"
	"fmt"
	"image"
	"image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"path"
	"strings"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

// Prober reads png, jpg, gif and svg sizes, wav, flac, ogg (vorbis, opus)
// and mp3 lengths and tags, and glb and fbx clips, rig, meshes and bones.
type Prober struct{}

var _ port.Prober = Prober{}

// Probe reads the metadata of the file called name from r, size bytes. it
// reads only a header and the tags, except a model's scene and an ogg's last page, which a reader
// that cannot seek reaches by reading the pages before it. tags at a file's
// end are read only from a reader that seeks. a missing or corrupt tag is
// left out, not an error.
func (Prober) Probe(name string, r io.Reader, size int64) (model.Meta, error) {
	var m model.Meta
	var err error
	tags := textTags{}
	switch ext := strings.ToLower(path.Ext(name)); ext {
	case ".png":
		m, err = imageConfig(png.DecodeConfig, r)
	case ".jpg":
		m, err = imageConfig(jpeg.DecodeConfig, r)
	case ".gif":
		m, err = imageConfig(gif.DecodeConfig, r)
	case ".svg":
		m, err = svgSize(r)
	case ".glb":
		m, err = glbScene(r, size)
	case ".fbx":
		m, err = fbxScene(r)
	case ".wav":
		m.Duration, err = wavLength(r, size, tags)
	case ".flac":
		m.Duration, err = flacLength(r, tags)
	case ".ogg":
		m.Duration, err = oggLength(r, tags)
	case ".mp3":
		m.Duration, err = mp3Length(r, size, tags)
	default:
		err = fmt.Errorf("no probe reads %q files", ext)
	}
	if err != nil {
		return model.Meta{}, fmt.Errorf("probe %s: %w", name, err)
	}
	if len(tags) > 0 {
		m.Metadata = tags
	}
	return m, nil
}

// imageConfig reads an image's size with an image package's DecodeConfig,
// which reads only the header.
func imageConfig(decode func(io.Reader) (image.Config, error), r io.Reader) (model.Meta, error) {
	c, err := decode(r)
	if err != nil {
		return model.Meta{}, err
	}
	if c.Width <= 0 || c.Height <= 0 {
		return model.Meta{}, fmt.Errorf("a %d×%d image", c.Width, c.Height)
	}
	return model.Meta{Width: c.Width, Height: c.Height}, nil
}

// maxLength is the longest sound the probe believes: a longer one is a
// header holding garbage, not a recording.
const maxLength = 24 * time.Hour

// length is units at perSecond units a second, in float so that no count a
// header can hold overflows. a non-positive or absurd length is an error.
func length(units, perSecond float64) (time.Duration, error) {
	if units <= 0 || perSecond <= 0 {
		return 0, fmt.Errorf("a length of %g units at %g a second", units, perSecond)
	}
	secs := units / perSecond
	if secs > maxLength.Seconds() {
		return 0, fmt.Errorf("a length of %.0f s, over %v: the header is corrupt", secs, maxLength)
	}
	return time.Duration(secs * float64(time.Second)), nil
}

// errTruncated is a file that ends before the field a probe needs.
var errTruncated = errors.New("the file ends inside its header")

// readFull reads len(p) bytes, saying so when the file ends first.
func readFull(r io.Reader, p []byte) error {
	if _, err := io.ReadFull(r, p); err != nil {
		if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
			return errTruncated
		}
		return err
	}
	return nil
}

// skip moves r n bytes on: a seek when r can, else a read.
func skip(r io.Reader, n int64) error {
	if n <= 0 {
		return nil
	}
	if s, ok := r.(io.Seeker); ok {
		_, err := s.Seek(n, io.SeekCurrent)
		return err
	}
	k, err := io.CopyN(io.Discard, r, n)
	if k < n && (err == nil || errors.Is(err, io.EOF)) {
		return errTruncated
	}
	return err
}
