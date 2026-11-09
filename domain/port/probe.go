package port

import (
	"io"

	"burk/domain/model"
)

// Prober reads an image's size or a sound's length from its file.
type Prober interface {
	// Probe reads the metadata of the file called name, a slash-separated
	// path whose extension says its format, from r, which holds size bytes.
	// a file it cannot read is an error.
	Probe(name string, r io.Reader, size int64) (model.Meta, error)
}
