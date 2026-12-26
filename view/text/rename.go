package text

import (
	"io"
	"strconv"

	"burk/domain/model"
)

// PackRename writes what a rename moved, one fact per line.
func PackRename(w io.Writer, r model.PackRename) error {
	facts := [][2]string{
		{"old", r.Old}, {"new", r.New},
		{"licences", strconv.Itoa(r.Licences)},
		{"tags", strconv.Itoa(r.Tags)},
		{"shortlists", strconv.Itoa(r.Shortlists)},
	}
	if r.DryRun {
		facts = append(facts, [2]string{"dry run", "nothing written"})
	}
	return writeFacts(w, facts)
}

// PackRenameJSON writes what a rename moved as one json document.
func PackRenameJSON(w io.Writer, r model.PackRename) error {
	return writeJSON(w, struct {
		Old        string `json:"old"`
		New        string `json:"new"`
		DryRun     bool   `json:"dry_run"`
		Licences   int    `json:"licences"`
		Tags       int    `json:"tags"`
		Shortlists int    `json:"shortlists"`
	}{r.Old, r.New, r.DryRun, r.Licences, r.Tags, r.Shortlists})
}
