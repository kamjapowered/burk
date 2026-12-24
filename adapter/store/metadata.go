package store

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
)

// encodeMetadata is md as the metadata column holds it: json, or "" for none.
func encodeMetadata(md map[string]string) string {
	if len(md) == 0 {
		return ""
	}
	b, _ := json.Marshal(md) // strings always marshal
	return string(b)
}

// decodeMetadata reads the metadata column back: nil for none.
func decodeMetadata(text string) (map[string]string, error) {
	if text == "" {
		return nil, nil
	}
	var md map[string]string
	if err := json.Unmarshal([]byte(text), &md); err != nil {
		return nil, fmt.Errorf("decode the metadata %q: %w", text, err)
	}
	return md, nil
}

// metadataWords is the metadata column of the search terms: md's values, not
// its keys, in their keys' order.
func metadataWords(md map[string]string) string {
	words := make([]string, 0, len(md))
	for _, k := range slices.Sorted(maps.Keys(md)) {
		words = append(words, md[k])
	}
	return strings.Join(words, " ")
}
