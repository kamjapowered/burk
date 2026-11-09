package cmd

import (
	"os"
	"regexp"
	"testing"
)

func TestReadme(t *testing.T) {
	t.Run("readme_shows_search_terms_with_a_star_quoted_as_zsh_globs_them", func(t *testing.T) {
		data, err := os.ReadFile("../README.md")
		if err != nil {
			t.Fatal(err)
		}
		quoted := regexp.MustCompile(`burk search '[^'\s]*\*[^']*'`)
		if !quoted.Match(data) {
			t.Errorf("README.md never shows burk search with a * term in quotes, like burk search 'footstep*'")
		}
	})
}
