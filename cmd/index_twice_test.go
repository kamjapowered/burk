package cmd

import (
	"path/filepath"
	"strings"
	"testing"

	"burk/testkit"
)

func TestIndexPathTwice(t *testing.T) {
	t.Run("a_zip_listing_a_path_twice_fails_the_index_naming_it", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		testkit.WriteZip(t, filepath.Join(root, "kenney.zip"),
			testkit.File{Path: "a.png", Data: []byte("one")},
			testkit.File{Path: "a.png", Data: []byte("two")})
		_, err := run(t, "index", "--root", root)
		if err == nil {
			t.Fatal("burk index on a zip listing a path twice succeeded, want an error")
		}
		if loc := "assets/kenney.zip!/a.png"; !strings.Contains(err.Error(), loc) || !strings.Contains(err.Error(), "twice") {
			t.Errorf("burk index said %q, want it to name %s, listed twice", err, loc)
		}
	})
}
