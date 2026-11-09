package text

import (
	"errors"
	"io"

	"burk/domain/service"
)

// Export writes an export's plan, one line per step.
func Export(w io.Writer, steps []service.Step) error {
	return errors.New("todo")
}

// ExportJSON writes an export's plan as one json document.
func ExportJSON(w io.Writer, game string, dryRun bool, steps []service.Step) error {
	return errors.New("todo")
}
