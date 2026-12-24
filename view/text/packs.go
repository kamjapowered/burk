// Package text renders burk's models for the terminal: plain text, or json
// with --json. It writes to an io.Writer and knows nothing about cobra.
package text

import (
	"fmt"
	"io"
	"strconv"
	"strings"

	"burk/domain/model"
)

// Packs writes one line per pack: key, name, kind, size, and how many
// assets it holds itself, then why it is unreadable when it is.
func Packs(w io.Writer, packs []model.Pack) error {
	for _, p := range packs {
		why := ""
		if p.Error != "" {
			why = "  unreadable: " + p.Error
		}
		if _, err := fmt.Fprintf(w, "%s  %s  %s  %d  %d%s\n", p.Key, p.Name, p.Kind, p.Size, p.Assets, why); err != nil {
			return err
		}
	}
	return nil
}

// packJSON is one pack in burk packs --json.
type packJSON struct {
	Key    string `json:"key"`
	Name   string `json:"name"`
	Kind   string `json:"kind"`
	Size   int64  `json:"size"`
	Assets int    `json:"assets"`
	Error  string `json:"error,omitempty"`
}

// PacksJSON writes the packs as one json document.
func PacksJSON(w io.Writer, packs []model.Pack) error {
	doc := struct {
		Packs []packJSON `json:"packs"`
	}{Packs: make([]packJSON, 0, len(packs))}
	for _, p := range packs {
		doc.Packs = append(doc.Packs, packJSON{Key: p.Key, Name: p.Name, Kind: string(p.Kind), Size: p.Size, Assets: p.Assets, Error: p.Error})
	}
	return writeJSON(w, doc)
}

// PackInfo writes one line per fact of a pack: key, name, kind, size, its
// assets with their count by kind, its own tags when it has any, and its
// licence: the confirmed one, or else the candidates.
func PackInfo(w io.Writer, p model.PackInfo) error {
	assets := strconv.Itoa(p.Assets)
	var kinds []string
	for _, k := range model.Kinds() {
		if n := p.Kinds[k]; n > 0 {
			kinds = append(kinds, fmt.Sprintf("%s %d", k, n))
		}
	}
	if len(kinds) > 0 {
		assets += ": " + strings.Join(kinds, ", ")
	}
	facts := [][2]string{
		{"key", p.Key}, {"name", p.Name}, {"kind", string(p.Kind)},
		{"size", strconv.FormatInt(p.Size, 10)}, {"assets", assets},
	}
	facts = append(facts, tagFacts(p.Tags)...)
	return writeFacts(w, append(facts, licenceFacts(p.Licence, p.Candidates)...))
}

// PackInfoJSON writes the pack as one json document. its licence is null
// until confirmed; the candidates are there only while it is not.
func PackInfoJSON(w io.Writer, p model.PackInfo) error {
	type packInfoJSON struct {
		packJSON
		Kinds      map[string]int `json:"kinds"`
		Tags       []string       `json:"tags"`
		Licence    *licenceJSON   `json:"licence"`
		Candidates *[]string      `json:"candidates,omitempty"`
	}
	j := packInfoJSON{
		packJSON: packJSON{Key: p.Key, Name: p.Name, Kind: string(p.Kind), Size: p.Size, Assets: p.Assets, Error: p.Error},
		Kinds:    map[string]int{}, Tags: append([]string{}, p.Tags...),
		Licence: toLicenceJSON(p.Licence),
	}
	if p.Licence == nil {
		candidates := append([]string{}, p.Candidates...)
		j.Candidates = &candidates
	}
	for k, n := range p.Kinds {
		j.Kinds[string(k)] = n
	}
	return writeJSON(w, struct {
		Pack packInfoJSON `json:"pack"`
	}{j})
}
