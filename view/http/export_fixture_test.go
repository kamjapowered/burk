package http_test

import (
	"encoding/json"
	"errors"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"burk/adapter/conf"
	"burk/adapter/gamedir"
	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

// otherKey is the pack exportServed adds to writeServeRoot's: another
// Sprites/door_open.png, so two assets want one target.
const otherKey = "assets/other.zip"

// exportServed is a handler over writeServeRoot's packs and other.zip,
// exporting into a games folder in a temp dir: demo and other are its
// games, beside a file (notes.txt) and a dot folder (.git) that are not.
type exportServed struct {
	h     http.Handler
	games string // the games folder, absolute
	files map[string][]byte
}

// demo is the assets folder of the game demo.
func (es exportServed) demo() string {
	return filepath.Join(es.games, "demo", "assets")
}

// newExportServed builds exportServed. with games false, the handler is
// given no games folder, as burk serve is when config.json names none.
// nothing outside the test's temp dirs is touched.
func newExportServed(t *testing.T, games bool) exportServed {
	t.Helper()
	root, files := writeServeRoot(t, t.TempDir())
	otherDoor := testkit.PNG(t, 2, 2)
	testkit.WriteZip(t, filepath.Join(root, "other.zip"), testkit.File{Path: "Sprites/door_open.png", Data: otherDoor})
	files[otherKey+"!/Sprites/door_open.png"] = otherDoor
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatalf("open the index: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	config := filepath.Join(t.TempDir(), "config")
	x := service.NewIndex(packfs.Opener{}, st).
		WithProber(probe.Prober{}).
		WithCache(packfs.NewLRU(1 << 20)).
		WithLicences(conf.LicenceFile(filepath.Join(config, "licences.json"))).
		WithTags(conf.TagFile(filepath.Join(config, "tags.json")))
	dir := filepath.Join(t.TempDir(), "games")
	for _, d := range []string{"demo", "other", ".git"} {
		if err := os.MkdirAll(filepath.Join(dir, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("ideas"), 0o644); err != nil {
		t.Fatal(err)
	}
	if games {
		x = x.WithGames(gamedir.Games(dir))
	}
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
	return exportServed{h: httpview.NewHandler(x, roots, static), games: dir, files: files}
}

// post sends body to target as POST, as json unless ct gives another
// Content-Type, from the browser on this machine.
func post(t *testing.T, h http.Handler, target, body string, ct ...string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, target, strings.NewReader(body))
	r.Host = "127.0.0.1:8095"
	r.Header.Set("Content-Type", "application/json")
	if len(ct) > 0 {
		r.Header.Set("Content-Type", ct[0])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// exportOn sends req as POST /api/export.
func (es exportServed) exportOn(t *testing.T, req httpview.ExportRequest) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(req)
	if err != nil {
		t.Fatal(err)
	}
	return post(t, es.h, "/api/export", string(body))
}

// planOf fails unless w is a 200 json ExportPlan, and returns it.
func planOf(t *testing.T, w *httptest.ResponseRecorder) httpview.ExportPlan {
	t.Helper()
	if w.Code != http.StatusOK || mediaType(w) != "application/json" {
		t.Fatalf("status %d, %s: %s, want 200 json", w.Code, w.Header().Get("Content-Type"), w.Body)
	}
	var p httpview.ExportPlan
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatalf("not an ExportPlan: %v: %s", err, w.Body)
	}
	return p
}

// stepLines are p's steps as comparable lines: outcome, file, id, owner.
func stepLines(p httpview.ExportPlan) []string {
	var lines []string
	for _, s := range p.Steps {
		lines = append(lines, s.Outcome+" | "+s.File+" | "+s.ID+" | "+s.Owner)
	}
	return lines
}

// filesUnder is every file under dir, slash-separated and relative to it,
// with its bytes: none when dir does not exist.
func filesUnder(t *testing.T, dir string) map[string]string {
	t.Helper()
	files := map[string]string{}
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil || d.IsDir() {
			return err
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(dir, p)
		files[filepath.ToSlash(rel)] = string(data)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}

// manifestOf reads the demo game's burk.json.
func (es exportServed) manifestOf(t *testing.T) []struct {
	File string `json:"file"`
	Pack string `json:"pack"`
	Path string `json:"path"`
} {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(es.demo(), "burk.json"))
	if err != nil {
		t.Fatalf("read burk.json: %v", err)
	}
	var m struct {
		Files []struct {
			File string `json:"file"`
			Pack string `json:"pack"`
			Path string `json:"path"`
		} `json:"files"`
	}
	if err := json.Unmarshal(data, &m); err != nil {
		t.Fatalf("burk.json: %v: %s", err, data)
	}
	return m.Files
}
