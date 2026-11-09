// Package text renders burk's models for the terminal: plain text, or json
// with --json. It writes to an io.Writer and knows nothing about cobra.
package text

import (
	"errors"
	"io"

	"burk/domain/model"
)

// Packs writes one line per pack: key, name, kind, size.
func Packs(w io.Writer, packs []model.Pack) error {
	return errors.New("todo")
}

// PacksJSON writes the packs as one json document.
func PacksJSON(w io.Writer, packs []model.Pack) error {
	return errors.New("todo")
}
