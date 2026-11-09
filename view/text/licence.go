package text

import (
	"io"

	"burk/domain/model"
)

// Licence writes what burk licence confirmed: the pack's key, then its
// licence lines.
func Licence(w io.Writer, key string, l model.Licence) error {
	return writeFacts(w, append([][2]string{{"key", key}}, licenceFacts(&l, nil)...))
}

// licenceFacts are a pack's licence lines: the confirmed file, or none, and
// its label; or else not confirmed, then one line per candidate.
func licenceFacts(l *model.Licence, candidates []string) [][2]string {
	if l == nil {
		facts := [][2]string{{"licence", "not confirmed"}}
		for _, c := range candidates {
			facts = append(facts, [2]string{"candidate", c})
		}
		return facts
	}
	file := l.File
	if file == "" {
		file = "none"
	}
	facts := [][2]string{{"licence", file}}
	if l.Label != "" {
		facts = append(facts, [2]string{"label", l.Label})
	}
	return facts
}

// licenceJSON is a confirmed licence in burk info --json: the file, or none
// true, and the label when there is one.
type licenceJSON struct {
	File  string `json:"file,omitempty"`
	None  bool   `json:"none,omitempty"`
	Label string `json:"label,omitempty"`
}

// toLicenceJSON returns l as json, nil when it is nil.
func toLicenceJSON(l *model.Licence) *licenceJSON {
	if l == nil {
		return nil
	}
	return &licenceJSON{File: l.File, None: l.File == "", Label: l.Label}
}
