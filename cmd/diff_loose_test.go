package cmd

import (
	"path/filepath"
	"testing"

	"burk/testkit"
)

func TestDiffLoosePack(t *testing.T) {
	t.Run("the_loose_pack_is_the_root_s_own_files_without_subfolders_and_zips", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		testkit.WriteFiles(t, root, stored("same.txt", "same"), stored("gone.txt", "gone!"),
			stored("sub/deep.txt", "deep"))
		testkit.WriteZip(t, filepath.Join(root, "pack.zip"), stored("in.txt", "in"))
		other := filepath.Join(home, "new")
		testkit.WriteFiles(t, other, stored("same.txt", "same"), stored("new.txt", "new"))

		want := "- gone.txt  5\n+ new.txt  3\n"
		if out := diffOK(t, "assets", other, "--root", root); out != want {
			t.Errorf("burk diff assets printed\n%s\nwant\n%s", out, want)
		}
	})
}
