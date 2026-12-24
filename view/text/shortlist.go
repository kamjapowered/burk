package text

import (
	"fmt"
	"io"
	"strings"
	"time"
	"unicode"

	"burk/domain/model"
)

// Shortlists writes one line per shortlist: name, open or closed, its counts
// by status, and its note when it has one.
func Shortlists(w io.Writer, lists []model.ShortlistSummary) error {
	for _, l := range lists {
		state := "open"
		if l.Closed {
			state = "closed"
		}
		note := ""
		if l.Note != "" {
			note = "  " + oneLine(l.Note)
		}
		if _, err := fmt.Fprintf(w, "%s  %s  %d picked  %d rejected  %d pending%s\n",
			l.Name, state, l.Picked, l.Rejected, l.Pending, note); err != nil {
			return err
		}
	}
	return nil
}

// ShortlistsJSON writes the shortlists as one json document.
func ShortlistsJSON(w io.Writer, lists []model.ShortlistSummary) error {
	type summaryJSON struct {
		Name      string `json:"name"`
		Note      string `json:"note,omitempty"`
		CreatedAt string `json:"created_at"`
		Closed    bool   `json:"closed"`
		Picked    int    `json:"picked"`
		Rejected  int    `json:"rejected"`
		Pending   int    `json:"pending"`
	}
	out := make([]summaryJSON, 0, len(lists))
	for _, l := range lists {
		out = append(out, summaryJSON{
			Name: l.Name, Note: l.Note, CreatedAt: timestamp(l.CreatedAt), Closed: l.Closed,
			Picked: l.Picked, Rejected: l.Rejected, Pending: l.Pending,
		})
	}
	return writeJSON(w, struct {
		Shortlists []summaryJSON `json:"shortlists"`
	}{out})
}

// ShortlistDetail writes a shortlist's facts, then one line per item: id,
// status, kind or missing, size in pixels or length (- when unknown), and
// locator.
func ShortlistDetail(w io.Writer, d model.ShortlistDetail) error {
	facts := [][2]string{{"name", d.Name}}
	if d.Note != "" {
		facts = append(facts, [2]string{"note", oneLine(d.Note)})
	}
	facts = append(facts, [2]string{"created", timestamp(d.CreatedAt)})
	if d.Closed {
		facts = append(facts, [2]string{"closed", "yes"})
	}
	if err := writeFacts(w, facts); err != nil {
		return err
	}
	for _, e := range d.Entries {
		kind, size := "missing", ""
		if e.Asset != nil {
			kind, size = string(e.Asset.Kind), meta(e.Asset.Meta)
		}
		if size == "" {
			size = "-"
		}
		if _, err := fmt.Fprintf(w, "%s  %s  %s  %s  %s\n", e.ID, e.Status, kind, size, e.Locator); err != nil {
			return err
		}
	}
	return nil
}

// ShortlistDetailJSON writes a shortlist as one json document. an item has
// its asset, or missing when the index does not hold it.
func ShortlistDetailJSON(w io.Writer, d model.ShortlistDetail) error {
	type itemJSON struct {
		ID      string     `json:"id"`
		Status  string     `json:"status"`
		Locator string     `json:"locator"`
		Asset   *assetJSON `json:"asset,omitempty"`
		Missing bool       `json:"missing,omitempty"`
	}
	type detailJSON struct {
		Name      string     `json:"name"`
		Note      string     `json:"note,omitempty"`
		CreatedAt string     `json:"created_at"`
		Closed    bool       `json:"closed"`
		Items     []itemJSON `json:"items"`
	}
	j := detailJSON{
		Name: d.Name, Note: d.Note, CreatedAt: timestamp(d.CreatedAt), Closed: d.Closed,
		Items: make([]itemJSON, 0, len(d.Entries)),
	}
	for _, e := range d.Entries {
		it := itemJSON{ID: e.ID, Status: string(e.Status), Locator: e.Locator, Missing: e.Asset == nil}
		if e.Asset != nil {
			a := toAssetJSON(*e.Asset, true)
			it.Asset = &a
		}
		j.Items = append(j.Items, it)
	}
	return writeJSON(w, struct {
		Shortlist detailJSON `json:"shortlist"`
	}{j})
}

// ShortlistDone writes what was done to the shortlist name.
func ShortlistDone(w io.Writer, name, done string) error {
	return writeFacts(w, [][2]string{{done, name}})
}

// timestamp is t in utc, as shortlists.json writes it.
func timestamp(t time.Time) string {
	return t.UTC().Format(time.RFC3339)
}

// oneLine is s with its control characters as spaces, so a note stays on its
// line.
func oneLine(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, s)
}
