package text

import (
	"errors"
	"io"

	"burk/domain/model"
)

// Search writes one line per hit: id, kind, size in pixels or length (- when
// unknown), pack name, path. a page short of its total ends with a line
// saying how many more there are.
func Search(w io.Writer, p model.Page) error {
	return errors.New("todo")
}

// SearchJSON writes the page as one json document.
func SearchJSON(w io.Writer, p model.Page) error {
	return errors.New("todo")
}

// Asset writes one line per fact of an asset: id, kind, pack, path, size,
// then crc32, size in pixels or length when known.
func Asset(w io.Writer, a model.Asset) error {
	return errors.New("todo")
}

// AssetJSON writes the asset as one json document.
func AssetJSON(w io.Writer, a model.Asset) error {
	return errors.New("todo")
}
