package text

import (
	"encoding/json"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"burk/domain/model"
)

// Search writes one line per hit: id, kind, size in pixels or length (- when
// unknown), pack name, path. a page short of its total ends with a line
// saying how many more there are.
func Search(w io.Writer, p model.Page) error {
	for _, h := range p.Hits {
		m := meta(h.Meta)
		if m == "" {
			m = "-"
		}
		if _, err := fmt.Fprintf(w, "%s  %s  %s  %s  %s\n", h.ID, h.Kind, m, h.PackName, h.Path); err != nil {
			return err
		}
	}
	if more := p.Total - len(p.Hits); more > 0 && len(p.Hits) > 0 {
		if _, err := fmt.Fprintf(w, "%d more: --limit %d lists all\n", more, p.Total); err != nil {
			return err
		}
	}
	return nil
}

// assetJSON is an asset in burk search --json and burk info --json. what is
// unknown is left out.
type assetJSON struct {
	ID         string `json:"id"`
	Kind       string `json:"kind"`
	Pack       string `json:"pack"`
	PackName   string `json:"pack_name,omitempty"`
	Path       string `json:"path"`
	Size       int64  `json:"size"`
	CRC32      string `json:"crc32,omitempty"`
	Width      int    `json:"width,omitempty"`
	Height     int    `json:"height,omitempty"`
	DurationMS int64  `json:"duration_ms,omitempty"`
	// Tags is nil in burk search --json, a list in burk info --json.
	Tags *[]string `json:"tags,omitempty"`
	// DerivedTags is only in burk info --json when non-empty.
	DerivedTags []string `json:"derived_tags,omitempty"`
	// Metadata is only in burk info --json: a search's hits stay compact.
	Metadata map[string]string `json:"metadata,omitempty"`
}

// toAssetJSON is a's json, with its crc32 when withCRC32 and it is known.
func toAssetJSON(a model.Asset, withCRC32 bool) assetJSON {
	j := assetJSON{
		ID: a.ID, Kind: string(a.Kind), Pack: a.Pack, Path: a.Path, Size: a.Size,
		Width: a.Width, Height: a.Height, DurationMS: a.Duration.Milliseconds(),
	}
	if withCRC32 && a.HasCRC32 {
		j.CRC32 = crc32Hex(a.CRC32)
	}
	return j
}

// SearchJSON writes the page as one json document: the counts hold every
// tab tag, 0 included, and next, the cursor that --after takes for the page
// after it, is left out on the last page.
func SearchJSON(w io.Writer, p model.Page) error {
	doc := struct {
		Total     int            `json:"total"`
		Counts    map[string]int `json:"counts"`
		TagCounts map[string]int `json:"tag_counts,omitempty"`
		Hits      []assetJSON    `json:"hits"`
		Next      string         `json:"next,omitempty"`
	}{Total: p.Total, Counts: map[string]int{}, TagCounts: p.TagCounts, Hits: make([]assetJSON, 0, len(p.Hits)), Next: p.Next}
	for _, k := range model.TabKinds() {
		doc.Counts[string(k)] = p.Counts[k]
	}
	for _, h := range p.Hits {
		j := toAssetJSON(h.Asset, false)
		j.PackName = h.PackName
		doc.Hits = append(doc.Hits, j)
	}
	return writeJSON(w, doc)
}

// Asset writes one line per fact of an asset: id, kind, pack, path, size,
// then crc32, size in pixels or length when known, its embedded metadata, and
// its tags when it has any.
func Asset(w io.Writer, a model.AssetInfo) error {
	facts := [][2]string{
		{"id", a.ID}, {"kind", string(a.Kind)}, {"pack", a.Pack}, {"path", a.Path},
		{"size", strconv.FormatInt(a.Size, 10)},
	}
	if a.HasCRC32 {
		facts = append(facts, [2]string{"crc32", crc32Hex(a.CRC32)})
	}
	if a.Width > 0 && a.Height > 0 {
		facts = append(facts, [2]string{"dimensions", meta(a.Meta)})
	}
	if a.Duration > 0 {
		facts = append(facts, [2]string{"duration", meta(a.Meta)})
	}
	facts = append(facts, metadataFacts(a.Metadata)...)
	if len(a.DerivedTags) > 0 {
		facts = append(facts, [2]string{"derived_tags", strings.Join(a.DerivedTags, " ")})
	}
	facts = append(facts, tagFacts(a.Tags)...)
	return writeFacts(w, facts)
}

// AssetJSON writes the asset as one json document, its tags a list even
// when empty.
func AssetJSON(w io.Writer, a model.AssetInfo) error {
	j := toAssetJSON(a.Asset, true)
	tags := append([]string{}, a.Tags...)
	j.Tags = &tags
	j.DerivedTags = a.DerivedTags
	j.Metadata = a.Metadata
	return writeJSON(w, struct {
		Asset assetJSON `json:"asset"`
	}{j})
}

// tagFacts is the tags line, all words on one line, or none without tags.
func tagFacts(tags []string) [][2]string {
	if len(tags) == 0 {
		return nil
	}
	return [][2]string{{"tags", strings.Join(tags, " ")}}
}

// meta is an image's size in pixels, 64x64, or a sound's length in seconds,
// 0.42s; "" when neither is known.
func meta(m model.Meta) string {
	switch {
	case m.Width > 0 && m.Height > 0:
		return fmt.Sprintf("%dx%d", m.Width, m.Height)
	case m.Duration > 0:
		// from whole milliseconds: a float of seconds prints 3.97 as 3.9699999999999998.
		return strconv.FormatFloat(float64(m.Duration.Round(time.Millisecond).Milliseconds())/1000, 'f', -1, 64) + "s"
	}
	return ""
}

// crc32Hex is a crc32 as 8 lower-case hex digits.
func crc32Hex(c uint32) string {
	return fmt.Sprintf("%08x", c)
}

// writeFacts writes one line per fact: its name, two spaces, its value.
func writeFacts(w io.Writer, facts [][2]string) error {
	for _, f := range facts {
		if _, err := fmt.Fprintf(w, "%s  %s\n", f[0], f[1]); err != nil {
			return err
		}
	}
	return nil
}

// writeJSON writes doc as one indented json document.
func writeJSON(w io.Writer, doc any) error {
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(doc)
}
