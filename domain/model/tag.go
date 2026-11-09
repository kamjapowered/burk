package model

import "errors"

// TagWord returns word as the owner's tag: one word as the index's
// tokenizer keeps it, letters and digits only, lower-cased. anything else,
// a - or _ inside it, a space, an empty word, is an error naming it.
func TagWord(word string) (string, error) {
	return "", errors.New("todo")
}
