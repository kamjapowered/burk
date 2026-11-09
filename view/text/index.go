package text

import (
	"fmt"
	"io"
	"time"

	"burk/domain/service"
)

// Index writes what burk index did on one line: packs, assets, the time it
// took to the millisecond.
func Index(w io.Writer, r service.Indexed, took time.Duration) error {
	_, err := fmt.Fprintf(w, "indexed %d packs, %d assets in %s\n", r.Packs, r.Assets, took.Round(time.Millisecond))
	return err
}
