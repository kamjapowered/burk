package text

import (
	"maps"
	"slices"
	"strings"
	"unicode"
)

// metadataFacts is a meta.<key> fact for each key of md, sorted. a value is
// text from a file: its control characters become spaces, so it stays on its
// line and cannot drive the terminal.
func metadataFacts(md map[string]string) [][2]string {
	var facts [][2]string
	for _, k := range slices.Sorted(maps.Keys(md)) {
		value := strings.Map(func(r rune) rune {
			if unicode.IsControl(r) {
				return ' '
			}
			return r
		}, md[k])
		facts = append(facts, [2]string{"meta." + k, value})
	}
	return facts
}
