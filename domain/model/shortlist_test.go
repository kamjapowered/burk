package model

import (
	"fmt"
	"strings"
	"testing"
)

func TestShortlistName(t *testing.T) {
	t.Run("lower_case_letters_digits_dashes_and_underscores_name_a_shortlist", func(t *testing.T) {
		for _, name := range []string{"a", "7", "doors", "door-sounds", "ui_v2", "0-a_b-", "a--b"} {
			if err := ShortlistName(name); err != nil {
				t.Errorf("ShortlistName(%q) = %v, want no error", name, err)
			}
		}
	})
	t.Run("any_other_name_is_refused_naming_it", func(t *testing.T) {
		for _, name := range []string{
			"", "Doors", "dOors", "door sounds", " doors", "doors ", "doors\n", "a/b", `a\b`, "..",
			"a.b", "-doors", "_doors", "döors", "doors!",
		} {
			err := ShortlistName(name)
			if err == nil || !strings.Contains(err.Error(), fmt.Sprintf("%q", name)) {
				t.Errorf("ShortlistName(%q) = %v, want an error naming it", name, err)
			}
		}
	})
}
