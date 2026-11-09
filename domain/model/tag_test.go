package model

import (
	"strconv"
	"strings"
	"testing"
)

func TestTagWord(t *testing.T) {
	// a tag is one word as the fts tokenizer (unicode61) keeps it: letters,
	// digits and marks, lower-cased. what the tokenizer would split, or
	// keep nothing of, is refused rather than split or dropped.
	cases := []struct {
		name string
		word string
		want string // "" when the word is refused
	}{
		{"a_lower_case_word_is_kept", "ui", "ui"},
		{"upper_case_is_lowered", "UI", "ui"},
		{"mixed_case_is_lowered", "Medieval", "medieval"},
		{"digits_are_part_of_a_word", "16px", "16px"},
		{"a_number_alone_is_a_word", "1bit", "1bit"},
		{"non_ascii_letters_are_kept_and_lowered", "Ärger", "ärger"},
		{"a_combining_mark_is_part_of_its_word", "café", "café"},
		{"an_empty_word_is_refused", "", ""},
		{"a_dash_inside_is_refused_as_two_words", "sci-fi", ""},
		{"an_underscore_inside_is_refused_as_two_words", "low_poly", ""},
		{"a_space_inside_is_refused_as_two_words", "cozy town", ""},
		{"a_leading_space_is_refused", " ui", ""},
		{"a_trailing_star_is_refused", "ui*", ""},
		{"a_dot_is_refused", "v1.2", ""},
		{"a_hash_is_refused", "#ui", ""},
		{"a_quote_is_refused", `"ui"`, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := TagWord(c.word)
			if c.want == "" {
				if err == nil {
					t.Fatalf("TagWord(%q) = %q, want an error", c.word, got)
				}
				if !strings.Contains(err.Error(), strconv.Quote(c.word)) {
					t.Errorf("TagWord(%q) = %q, want it to name the word as %s", c.word, err, strconv.Quote(c.word))
				}
				return
			}
			if err != nil || got != c.want {
				t.Errorf("TagWord(%q) = %q, %v; want %q", c.word, got, err, c.want)
			}
		})
	}
}
