package text

import (
	"errors"
	"io"

	"burk/domain/model"
)

// PackRename writes what a rename moved, one fact per line.
func PackRename(w io.Writer, r model.PackRename) error {
	return errors.New("not implemented")
}

// PackRenameJSON writes what a rename moved as one json document.
func PackRenameJSON(w io.Writer, r model.PackRename) error {
	return errors.New("not implemented")
}
