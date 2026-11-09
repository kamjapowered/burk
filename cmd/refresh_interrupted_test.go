package cmd

import (
	"errors"
	"io/fs"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
	"burk/testkit"
)

// brokenNested is packfs.Opener, except that a nested zip called inner.zip
// cannot be opened.
type brokenNested struct{ packfs.Opener }

func (o brokenNested) OpenZip(fsys fs.FS, name string) (port.Zip, error) {
	if strings.HasSuffix(name, "inner.zip") {
		return nil, errors.New("inner.zip: broken")
	}
	return o.Opener.OpenZip(fsys, name)
}

func TestInterruptedRefresh(t *testing.T) {
	t.Run("a_run_stopped_at_a_nested_zip_is_read_again_by_the_next_run", func(t *testing.T) {
		home := isolate(t)
		root := writeRefreshRoot(t, home)
		indexLines(t, "--root", root)
		zip := filepath.Join(root, "kenney.zip")
		inner := testkit.ZipBytes(t, testkit.File{Path: "y.png", Data: []byte("y png")})
		testkit.WriteZip(t, zip,
			testkit.File{Path: "a.png", Data: []byte("png one")},
			testkit.File{Path: "inner.zip", Data: inner})
		stamp(t, zip, touched)
		roots, err := model.NewRoots([]string{root})
		if err != nil {
			t.Fatal(err)
		}
		st, err := store.Open(cachedIndexPath(home))
		if err != nil {
			t.Fatal(err)
		}
		_, err = service.NewIndex(brokenNested{}, st).Run(roots, false)
		st.Close()
		if err == nil {
			t.Fatal("a run whose nested zip cannot be opened succeeded, want an error")
		}
		indexLines(t, "--root", root)
		if got := assetPaths(t, home, "assets/kenney.zip!/inner.zip"); !slices.Equal(got, []string{"y.png"}) {
			t.Errorf("after the stopped run and a good one, inner.zip lists %q, want the zip's y.png", got)
		}
		if got := assetPaths(t, home, "assets/kenney.zip"); !slices.Equal(got, []string{"a.png"}) {
			t.Errorf("after the stopped run and a good one, kenney.zip lists %q, want a.png", got)
		}
	})
}
