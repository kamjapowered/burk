package http_test

import (
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"testing/fstest"

	"burk/adapter/conf"
	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// the packs of writeServeRoot, by key.
const (
	kenneyKey = "assets/kenney.zip"
	extraKey  = "assets/kenney.zip!/Nested/extra.zip"
	soundsKey = "assets/sounds"
)

// the app's files as the handler tests stand them in: markers, so a test can
// tell which one was served.
const (
	indexMarker = "<!doctype html><title>burk</title>burk-index-marker"
	appMarker   = "console.log(\"burk-app-marker\");\n"
	styleMarker = "/* burk-style-marker */\n"
)

// served is a handler over writeServeRoot's packs, the bytes of each of their
// files by locator, how many times a pack was opened since it was built, and
// the tags.json its tags live in, in a temp dir.
type served struct {
	h     http.Handler
	files map[string][]byte
	opens *atomic.Int64
	tags  string
}

// writeServeRoot builds <dir>/assets and returns it, with each file's bytes
// by locator:
//
//	assets/kenney.zip            zip     Sprites/door_open.png (8×8), Sprites/stored.png (4×4, stored),
//	                                     Audio/door_open.ogg, Audio/rain.wav (1 s), Vector/door.svg,
//	                                     Fonts/blocky.ttf, Pages/index.html (a script)
//	assets/kenney.zip!/Nested/extra.zip  blip.wav
//	assets/sounds                folder  thunder.wav
func writeServeRoot(t *testing.T, dir string) (string, map[string][]byte) {
	t.Helper()
	root := filepath.Join(dir, "assets")
	blip := testkit.WAV(8000, 1, 16, 400)
	kenney := []testkit.File{
		{Path: "Sprites/door_open.png", Data: testkit.PNG(t, 8, 8)},
		{Path: "Sprites/stored.png", Data: testkit.PNG(t, 4, 4), Stored: true},
		{Path: "Audio/door_open.ogg", Data: testkit.OggVorbis(44100, 1, 22050)},
		{Path: "Audio/rain.wav", Data: testkit.WAV(8000, 1, 16, 8000)},
		{Path: "Vector/door.svg", Data: testkit.SVG(`width="16" height="16"`)},
		{Path: "Fonts/blocky.ttf", Data: []byte("\x00\x01\x00\x00not a real font")},
		{Path: "Pages/index.html", Data: []byte("<script>alert(document.cookie)</script>")},
	}
	files := map[string][]byte{}
	for _, f := range kenney {
		files[kenneyKey+"!/"+f.Path] = f.Data
	}
	files[extraKey+"!/blip.wav"] = blip
	nested := testkit.ZipBytes(t, testkit.File{Path: "blip.wav", Data: blip})
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"),
		append(kenney, testkit.File{Path: "Nested/extra.zip", Data: nested})...)
	thunder := testkit.WAV(8000, 1, 16, 4000)
	testkit.WriteFiles(t, filepath.Join(root, "sounds"), testkit.File{Path: "thunder.wav", Data: thunder})
	files[soundsKey+"!/thunder.wav"] = thunder
	return root, files
}

// countingOpener is packfs's opener, counting every root and zip it opens.
type countingOpener struct {
	packfs.Opener
	opens *atomic.Int64
}

func (o countingOpener) OpenRoot(path string) (port.FS, error) {
	o.opens.Add(1)
	return o.Opener.OpenRoot(path)
}

func (o countingOpener) OpenZip(fsys fs.FS, name string) (port.Zip, error) {
	o.opens.Add(1)
	return o.Opener.OpenZip(fsys, name)
}

// newServed indexes writeServeRoot's packs into a temp db and returns the
// handler over them, with the app's files from static: the markers when
// static is nil. nothing outside the test's temp dirs is touched.
func newServed(t *testing.T, static fs.FS) served {
	t.Helper()
	root, files := writeServeRoot(t, t.TempDir())
	return serveRoot(t, root, files, static)
}

func serveRoot(t *testing.T, root string, files map[string][]byte, static fs.FS) served {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatalf("open the index: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	opens := &atomic.Int64{}
	tags := filepath.Join(t.TempDir(), "config", "tags.json")
	x := service.NewIndex(countingOpener{opens: opens}, st).
		WithProber(probe.Prober{}).
		WithCache(packfs.NewLRU(1 << 20)).
		WithTags(conf.TagFile(tags))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatalf("index the fixture: %v", err)
	}
	if static == nil {
		static = fstest.MapFS{
			"index.html": {Data: []byte(indexMarker)},
			"app.js":     {Data: []byte(appMarker)},
			"style.css":  {Data: []byte(styleMarker)},
		}
	}
	opens.Store(0)
	return served{h: httpview.NewHandler(x, roots, static), files: files, opens: opens, tags: tags}
}

// idOf is the id of the asset at path in the pack key.
func idOf(key, path string) string {
	return model.AssetID(key + "!/" + path)
}

// do sends a request for target to h, from the browser on this machine:
// Host 127.0.0.1:8095, then each header of hdr (pairs, "Host" included).
func do(t *testing.T, h http.Handler, method, target string, hdr ...string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, target, nil)
	r.Host = "127.0.0.1:8095"
	for i := 0; i+1 < len(hdr); i += 2 {
		if http.CanonicalHeaderKey(hdr[i]) == "Host" {
			r.Host = hdr[i+1]
			continue
		}
		r.Header.Set(hdr[i], hdr[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// get is do with GET.
func get(t *testing.T, h http.Handler, target string, hdr ...string) *httptest.ResponseRecorder {
	t.Helper()
	return do(t, h, http.MethodGet, target, hdr...)
}

// mediaType is the response's Content-Type without its parameters.
func mediaType(w *httptest.ResponseRecorder) string {
	ct := w.Header().Get("Content-Type")
	for i, c := range ct {
		if c == ';' {
			return ct[:i]
		}
	}
	return ct
}

// wantJSONError fails unless w has status and an ErrorBody with a message.
func wantJSONError(t *testing.T, w *httptest.ResponseRecorder, status int) {
	t.Helper()
	if w.Code != status {
		t.Errorf("status %d, want %d: %s", w.Code, status, w.Body)
	}
	if mt := mediaType(w); mt != "application/json" {
		t.Errorf("Content-Type %q, want application/json", w.Header().Get("Content-Type"))
	}
	var body httpview.ErrorBody
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("error body is not json: %v: %s", err, w.Body)
	}
	if body.Error == "" {
		t.Errorf("error body has no message: %s", w.Body)
	}
}
