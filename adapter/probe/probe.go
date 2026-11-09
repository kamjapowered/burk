// Package probe reads an image's size and a sound's length from their
// headers or framing, hand-written from the formats' specs, stdlib only. It
// is the only package besides adapter/thumb that imports image decoders.
package probe

import (
	"errors"
	"io"

	"burk/domain/model"
	"burk/domain/port"
)

// Prober reads png, jpg, gif and svg sizes, and wav, flac, ogg (vorbis,
// opus) and mp3 lengths.
type Prober struct{}

var _ port.Prober = Prober{}

// Probe reads the metadata of the file called name from r, size bytes.
func (Prober) Probe(name string, r io.Reader, size int64) (model.Meta, error) {
	return model.Meta{}, errors.New("todo")
}
