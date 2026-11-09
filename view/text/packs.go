// Package text renders burk's models for the terminal: plain text, or json
// with --json. It writes to an io.Writer and knows nothing about cobra.
package text

import (
	"encoding/json"
	"fmt"
	"io"

	"burk/domain/model"
)

// Packs writes one line per pack: key, name, kind, size.
func Packs(w io.Writer, packs []model.Pack) error {
	for _, p := range packs {
		if _, err := fmt.Fprintf(w, "%s  %s  %s  %d\n", p.Key, p.Name, p.Kind, p.Size); err != nil {
			return err
		}
	}
	return nil
}

// packJSON is one pack in burk packs --json.
type packJSON struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	Kind string `json:"kind"`
	Size int64  `json:"size"`
}

// PacksJSON writes the packs as one json document.
func PacksJSON(w io.Writer, packs []model.Pack) error {
	doc := struct {
		Packs []packJSON `json:"packs"`
	}{Packs: make([]packJSON, 0, len(packs))}
	for _, p := range packs {
		doc.Packs = append(doc.Packs, packJSON{Key: p.Key, Name: p.Name, Kind: string(p.Kind), Size: p.Size})
	}
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(doc)
}
