package text

import (
	"errors"
	"io"

	"burk/domain/model"
)

// Diff writes one line per differing file, sorted by path.
func Diff(w io.Writer, d model.PackDiff) error {
	return errors.New("not implemented")
}

// DiffJSON writes the diff of the packs old and new as one json document.
func DiffJSON(w io.Writer, old, new string, d model.PackDiff) error {
	return errors.New("not implemented")
}
