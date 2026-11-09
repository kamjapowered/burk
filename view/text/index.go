package text

import (
	"errors"
	"io"
	"time"

	"burk/domain/service"
)

// Index writes what burk index did: packs, assets, the time it took.
func Index(w io.Writer, r service.Indexed, took time.Duration) error {
	return errors.New("todo")
}
