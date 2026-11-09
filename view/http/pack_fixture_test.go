package http_test

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"testing"
	"testing/fstest"

	"burk/adapter/conf"
	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// the packs of writePackRoot, by key: a key with spaces, and a zip nested
// in it whose name an old tool wrote in cp437.
const (
	townKey   = "assets/town pack.zip"
	extrasKey = townKey + "!/Extras (15ü).zip"
	rainKey   = "assets/sounds"
)

// writePackRoot builds <dir>/assets and returns it:
//
//	assets/town pack.zip  zip     Licence.md, Docs/credits.txt: its candidates, in that order;
//	                              Tiles/cobble.png, Tiles/roof.png, and Extras (15\x81).zip,
//	                              its name in cp437 (Extras (15ü).zip)
//	assets/town pack.zip!/Extras (15ü).zip  Tiles/well.png, CREDITS.txt
//	assets/sounds         folder  roof_rain.wav
func writePackRoot(t *testing.T, dir string) string {
	t.Helper()
	root := filepath.Join(dir, "assets")
	extras := testkit.ZipBytes(t,
		testkit.File{Path: "Tiles/well.png", Data: testkit.PNG(t, 4, 4)},
		testkit.File{Path: "CREDITS.txt", Data: []byte("tiles by someone")})
	testkit.WriteZip(t, filepath.Join(root, "town pack.zip"),
		testkit.File{Path: "Licence.md", Data: []byte("# licence")},
		testkit.File{Path: "Docs/credits.txt", Data: []byte("town by someone")},
		testkit.File{Path: "Tiles/cobble.png", Data: testkit.PNG(t, 4, 4)},
		testkit.File{Path: "Tiles/roof.png", Data: testkit.PNG(t, 8, 8)},
		testkit.File{Path: "Extras (15\x81).zip", Data: extras, NonUTF8: true})
	testkit.WriteFiles(t, filepath.Join(root, "sounds"),
		testkit.File{Path: "roof_rain.wav", Data: testkit.WAV(8000, 1, 16, 800)})
	return root
}

// packServed is a handler over writePackRoot's packs, with the
// licences.json and tags.json it writes, in temp dirs.
type packServed struct {
	h        http.Handler
	licences string
	tags     string
}

// newPackServed indexes writePackRoot's packs into a temp db and returns
// the handler over them, reading and writing the owner's files in a temp
// config folder, as burk serve wires them.
func newPackServed(t *testing.T) packServed {
	t.Helper()
	root := writePackRoot(t, t.TempDir())
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatalf("open the index: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	config := filepath.Join(t.TempDir(), "config")
	licences := filepath.Join(config, "licences.json")
	tags := filepath.Join(config, "tags.json")
	x := service.NewIndex(packfs.Opener{}, st).
		WithProber(probe.Prober{}).
		WithCache(packfs.NewLRU(1 << 20)).
		WithLicences(conf.LicenceFile(licences)).
		WithTags(conf.TagFile(tags))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatalf("index the fixture: %v", err)
	}
	static := fstest.MapFS{
		"index.html": {Data: []byte(indexMarker)},
		"app.js":     {Data: []byte(appMarker)},
		"style.css":  {Data: []byte(styleMarker)},
	}
	return packServed{h: httpview.NewHandler(x, roots, static), licences: licences, tags: tags}
}

// packURL is the api url of the pack with key, its key one path segment,
// escaped as the browser's encodeURIComponent escapes it.
func packURL(key string, rest ...string) string {
	u := "/api/packs/" + url.PathEscape(key)
	for _, r := range rest {
		u += "/" + r
	}
	return u
}

// getOn and putOn are get and put on ps's handler.
func (ps packServed) getOn(t *testing.T, target string) *httptest.ResponseRecorder {
	t.Helper()
	return get(t, ps.h, target)
}

func (ps packServed) putOn(t *testing.T, target, body string, ct ...string) *httptest.ResponseRecorder {
	t.Helper()
	return put(t, ps.h, target, body, ct...)
}
