package cmd

import (
	"strings"
	"testing"
)

func TestTagRemoveNoWord(t *testing.T) {
	t.Run("remove_without_a_word_says_to_name_one_to_remove", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		_, err := run(t, "tag", licKenney, "--remove", "--root", root)
		if err == nil {
			t.Fatal("burk tag --remove with no word succeeded, want an error")
		}
		if want := "burk tag " + licKenney + " ui --remove"; !strings.Contains(err.Error(), want) {
			t.Errorf("burk tag --remove with no word said %q, want it to say %s", err, want)
		}
	})
}
