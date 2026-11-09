package model

import (
	"fmt"
	"strings"
	"unicode"
)

// TagWord returns word as the owner's tag: one word as the index's
// tokenizer keeps it, letters and digits only, lower-cased. anything else,
// a - or _ inside it, a space, an empty word, is an error naming it: the
// tokenizer would split it or drop it, and the tag would match as
// something else.
func TagWord(word string) (string, error) {
	if word == "" {
		return "", fmt.Errorf("tag %q: a tag is one word, not empty", word)
	}
	for _, r := range word {
		if !unicode.IsLetter(r) && !unicode.IsNumber(r) && !unicode.IsMark(r) {
			return "", fmt.Errorf("tag %q: a tag is one word of letters and digits, without %q", word, r)
		}
	}
	return strings.ToLower(word), nil
}
