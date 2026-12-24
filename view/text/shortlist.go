package text

import (
	"errors"
	"io"

	"burk/domain/model"
)

var errShortlistStub = errors.New("not implemented")

// Shortlists writes one line per shortlist.
func Shortlists(w io.Writer, lists []model.ShortlistSummary) error {
	return errShortlistStub
}

// ShortlistsJSON writes the shortlists as one json document.
func ShortlistsJSON(w io.Writer, lists []model.ShortlistSummary) error {
	return errShortlistStub
}

// ShortlistDetail writes a shortlist's facts, then one line per item.
func ShortlistDetail(w io.Writer, d model.ShortlistDetail) error {
	return errShortlistStub
}

// ShortlistDetailJSON writes a shortlist as one json document.
func ShortlistDetailJSON(w io.Writer, d model.ShortlistDetail) error {
	return errShortlistStub
}
