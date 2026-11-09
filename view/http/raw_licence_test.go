package http_test

import (
	"net/http"
	"path/filepath"
	"testing"
	"testing/fstest"

	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// TestRawLicenceTypes: the licence files the pack page links through /raw
// are shown by the browser, a pdf as a pdf and a file with no extension as
// text, sandboxed and never sniffed; html stays application/octet-stream.
func TestRawLicenceTypes(t *testing.T) {
	const key = "assets/terms.zip"
	root := filepath.Join(t.TempDir(), "assets")
	testkit.WriteZip(t, filepath.Join(root, "terms.zip"),
		testkit.File{Path: "Licence.pdf", Data: []byte("%PDF-1.4\n%%EOF\n")},
		testkit.File{Path: "LICENSE", Data: []byte("CC0")},
		testkit.File{Path: "Docs/COPYING", Data: []byte("<script>alert(1)</script>")},
		testkit.File{Path: "Readme.html", Data: []byte("<script>alert(1)</script>")})
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	x := service.NewIndex(packfs.Opener{}, st).WithCache(packfs.NewLRU(1 << 20))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	h := httpview.NewHandler(x, roots, fstest.MapFS{})

	cases := []struct{ name, path, contentType string }{
		{"a_pdf_is_application_pdf", "Licence.pdf", "application/pdf"},
		{"a_file_with_no_extension_is_text", "LICENSE", "text/plain; charset=utf-8"},
		{"a_nested_file_with_no_extension_is_text", "Docs/COPYING", "text/plain; charset=utf-8"},
		{"html_is_still_octet_stream", "Readme.html", "application/octet-stream"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := get(t, h, "/raw/"+idOf(key, c.path))
			if w.Code != http.StatusOK {
				t.Fatalf("status %d: %s, want 200", w.Code, w.Body)
			}
			if got := w.Header().Get("Content-Type"); got != c.contentType {
				t.Errorf("Content-Type %q, want %q", got, c.contentType)
			}
			if got := w.Header().Get("Content-Security-Policy"); got != "sandbox; default-src 'none'" {
				t.Errorf("Content-Security-Policy %q, want sandbox; default-src 'none'", got)
			}
			if got := w.Header().Get("X-Content-Type-Options"); got != "nosniff" {
				t.Errorf("X-Content-Type-Options %q, want nosniff", got)
			}
		})
	}
}
