package text

import (
	"io"

	"burk/domain/service"
)

// Tagged writes what burk tag changed: the asset's id and locator, or the
// pack's key, then the words it holds now, when it holds any.
func Tagged(w io.Writer, t service.Tagged) error {
	facts := [][2]string{}
	if t.Asset != nil {
		facts = append(facts, [2]string{"id", t.Asset.ID}, [2]string{"locator", t.Asset.Locator})
	} else {
		facts = append(facts, [2]string{"key", t.Pack.Key})
	}
	return writeFacts(w, append(facts, tagFacts(t.Tags)...))
}
