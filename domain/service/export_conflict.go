package service

import (
	"errors"
	"fmt"
	"strings"
)

// refuseConflicts returns an error naming every conflict and what to do
// about it; nil when there is none.
func refuseConflicts(steps []Step) error {
	var lines []string
	var elsewhere, otherMode bool
	for _, s := range steps {
		if s.Outcome != OutcomeConflict {
			continue
		}
		switch s.Owner {
		case "":
			elsewhere = true
			lines = append(lines, fmt.Sprintf("  %s: %s would replace a file burk did not export", s.File, s.Asset.Locator))
		case s.Asset.Locator:
			otherMode = true
			lines = append(lines, fmt.Sprintf("  %s: already holds %s %s, not %s", s.File, s.Owner, trimMode(!s.Trimmed), trimMode(s.Trimmed)))
		default:
			elsewhere = true
			lines = append(lines, fmt.Sprintf("  %s: already holds %s, not %s", s.File, s.Owner, s.Asset.Locator))
		}
	}
	if len(lines) == 0 {
		return nil
	}
	if elsewhere {
		lines = append(lines, "give --to <folder> to put the assets elsewhere")
	}
	if otherMode {
		lines = append(lines, "to switch between trimmed and untrimmed, delete the file from the game and export it again")
	}
	return errors.New("export refused, nothing written:\n" + strings.Join(lines, "\n"))
}

// trimMode names an export's mode.
func trimMode(trimmed bool) string {
	if trimmed {
		return "trimmed"
	}
	return "untrimmed"
}
