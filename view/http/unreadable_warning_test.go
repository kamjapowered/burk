package http_test

import (
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"burk/adapter/conf"
	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

func TestRefreshWarnsOnStderr(t *testing.T) {
	root := filepath.Join(t.TempDir(), "assets")
	testkit.WriteFiles(t, root, testkit.File{Path: "bad.zip", Data: []byte("junk")})
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	config := t.TempDir()
	x := service.NewIndex(packfs.Opener{}, st).
		WithLicences(conf.LicenceFile(filepath.Join(config, "licences.json"))).
		WithTags(conf.TagFile(filepath.Join(config, "tags.json")))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	old := os.Stderr
	os.Stderr = w
	h := httpview.NewHandler(x, roots, fstest.MapFS{})
	os.Stderr = old
	get(t, h, "/api/search?q=x")
	w.Close()
	got, err := io.ReadAll(r)
	if err != nil || !strings.Contains(string(got), "assets/bad.zip is unreadable") {
		t.Errorf("a refresh over http wrote %q (%v) on stderr, want a warning naming assets/bad.zip", got, err)
	}
}
