package text

import (
	"cmp"
	"fmt"
	"io"
	"slices"

	"burk/domain/model"
)

// Diff writes one line per differing file, sorted by path.
func Diff(w io.Writer, d model.PackDiff) error {
	type line struct{ path, text string }
	var lines []line
	for _, f := range d.Added {
		lines = append(lines, line{f.Path, fmt.Sprintf("+ %s  %d", f.Path, f.Size)})
	}
	for _, f := range d.Removed {
		lines = append(lines, line{f.Path, fmt.Sprintf("- %s  %d", f.Path, f.Size)})
	}
	for _, f := range d.Changed {
		lines = append(lines, line{f.Path, fmt.Sprintf("~ %s  %d -> %d", f.Path, f.OldSize, f.NewSize)})
	}
	if len(lines) == 0 {
		_, err := fmt.Fprintln(w, "no changes")
		return err
	}
	slices.SortFunc(lines, func(a, b line) int { return cmp.Compare(a.path, b.path) })
	for _, l := range lines {
		if _, err := fmt.Fprintln(w, l.text); err != nil {
			return err
		}
	}
	return nil
}

// diffFileJSON is an added or removed file in burk diff --json.
type diffFileJSON struct {
	Path string `json:"path"`
	Size int64  `json:"size"`
}

// changedFileJSON is a changed file in burk diff --json.
type changedFileJSON struct {
	Path    string `json:"path"`
	OldSize int64  `json:"old_size"`
	NewSize int64  `json:"new_size"`
}

// DiffJSON writes the diff of the packs old and new as one json document.
func DiffJSON(w io.Writer, old, new string, d model.PackDiff) error {
	files := func(in []model.DiffFile) []diffFileJSON {
		out := make([]diffFileJSON, 0, len(in))
		for _, f := range in {
			out = append(out, diffFileJSON{f.Path, f.Size})
		}
		return out
	}
	changed := make([]changedFileJSON, 0, len(d.Changed))
	for _, f := range d.Changed {
		changed = append(changed, changedFileJSON{f.Path, f.OldSize, f.NewSize})
	}
	return writeJSON(w, struct {
		Old       string            `json:"old"`
		New       string            `json:"new"`
		Added     []diffFileJSON    `json:"added"`
		Removed   []diffFileJSON    `json:"removed"`
		Changed   []changedFileJSON `json:"changed"`
		Unchanged int               `json:"unchanged"`
	}{old, new, files(d.Added), files(d.Removed), changed, d.Unchanged})
}
