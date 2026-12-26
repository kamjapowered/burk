package text

import (
	"fmt"
	"io"

	"burk/domain/service"
)

// Export writes an export's plan, one line per step: outcome, file, id,
// locator, and for a conflict whom the file belongs to, or that it holds the
// same asset in the other trim mode.
func Export(w io.Writer, steps []service.Step) error {
	for _, s := range steps {
		line := fmt.Sprintf("%s  %s  %s  %s", s.Outcome, s.File, s.Asset.ID, s.Asset.Locator)
		switch {
		case s.Outcome == service.OutcomeConflict && s.Owner == s.Asset.Locator && s.Trimmed:
			line += "  already exported untrimmed"
		case s.Outcome == service.OutcomeConflict && s.Owner == s.Asset.Locator:
			line += "  already exported trimmed"
		case s.Outcome == service.OutcomeConflict && s.Owner != "":
			line += "  owned by " + s.Owner
		case s.Outcome == service.OutcomeConflict:
			line += "  not exported by burk"
		}
		if _, err := fmt.Fprintln(w, line); err != nil {
			return err
		}
	}
	return nil
}

// stepJSON is one step in burk export --json.
type stepJSON struct {
	Outcome string `json:"outcome"`
	File    string `json:"file"`
	ID      string `json:"id"`
	Pack    string `json:"pack"`
	Path    string `json:"path"`
	Owner   string `json:"owner,omitempty"`
}

// ExportJSON writes an export's plan as one json document.
func ExportJSON(w io.Writer, game string, dryRun bool, steps []service.Step) error {
	doc := struct {
		Game   string     `json:"game"`
		DryRun bool       `json:"dry_run"`
		Steps  []stepJSON `json:"steps"`
	}{Game: game, DryRun: dryRun, Steps: make([]stepJSON, 0, len(steps))}
	for _, s := range steps {
		doc.Steps = append(doc.Steps, stepJSON{
			Outcome: string(s.Outcome), File: s.File, ID: s.Asset.ID,
			Pack: s.Asset.Pack, Path: s.Asset.Path, Owner: s.Owner,
		})
	}
	return writeJSON(w, doc)
}
