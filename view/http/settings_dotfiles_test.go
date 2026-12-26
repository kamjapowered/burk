package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
	httpview "burk/view/http"
)

type dotSettings struct{ value httpview.Settings }

func (s *dotSettings) Read() (httpview.Settings, error) { return s.value, nil }
func (s *dotSettings) Write(v httpview.Settings) error  { s.value = v; return nil }

// TestSettingsDotfilesRebuildTheLiveIndex: the handler itself applies a saved
// hide_dotfiles to its index, so search and packs answer with it at once.
func TestSettingsDotfilesRebuildTheLiveIndex(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "assets")
	file := func(p string) testkit.File { return testkit.File{Path: p, Data: []byte(p)} }
	testkit.WriteFiles(t, dir, file(".DS_Store"), file("loose.png"), file(".hidden_pack/secret.png"), file("pack/keep.png"), file("pack/._keep.png"), file("__MACOSX/root.png"), file("pack/__MACOSX/folder.png"))
	testkit.WriteZip(t, filepath.Join(dir, "kit.zip"), file("a.png"), file(".meta/b.png"), file("__MACOSX/zip.png"))
	roots, err := model.NewRoots([]string{dir})
	if err != nil {
		t.Fatal(err)
	}
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	x := service.NewIndex(packfs.Opener{}, st)
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	saved := &dotSettings{value: httpview.Settings{Roots: []string{dir}, Theme: "system", HideDotfiles: false}}
	h := httpview.NewSettingsHandler(x, roots, fstest.MapFS{}, saved, nil)

	answer := func(method, target, body string, into any) string {
		t.Helper()
		req := httptest.NewRequest(method, "http://localhost"+target, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("%s %s: %d %s", method, target, w.Code, w.Body)
		}
		if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
			t.Fatalf("%s %s: %v: %s", method, target, err, w.Body)
		}
		return w.Body.String()
	}
	put := func(hide bool) {
		t.Helper()
		body, err := json.Marshal(httpview.Settings{Roots: []string{dir}, Theme: "system", HideDotfiles: hide})
		if err != nil {
			t.Fatal(err)
		}
		var got httpview.Settings
		answer(http.MethodPut, "/api/settings", string(body), &got)
		if got.HideDotfiles != hide || saved.value.HideDotfiles != hide {
			t.Errorf("PUT %t: answered %t, saved %t", hide, got.HideDotfiles, saved.value.HideDotfiles)
		}
		raw := answer(http.MethodGet, "/api/settings", "", &got)
		if got.HideDotfiles != hide || !strings.Contains(raw, `"hide_dotfiles":`) {
			t.Errorf("GET after PUT %t: %s", hide, raw)
		}
	}
	check := func(when string, total, images int, packs map[string]int) {
		t.Helper()
		var page httpview.SearchResult
		answer(http.MethodGet, "/api/search", "", &page)
		if page.Total != total || page.Counts["image"] != images {
			t.Errorf("%s: total %d, counts %v, want %d assets, %d images", when, page.Total, page.Counts, total, images)
		}
		var rows []httpview.PackRow
		answer(http.MethodGet, "/api/packs", "", &rows)
		got := map[string]int{}
		var keys []string
		for _, r := range rows {
			got[r.Key] = r.Assets
			keys = append(keys, r.Key)
		}
		slices.Sort(keys)
		if len(got) != len(packs) {
			t.Errorf("%s: packs %q, want %v", when, keys, packs)
		}
		for k, n := range packs {
			if got[k] != n {
				t.Errorf("%s: pack %s holds %d assets, want %d", when, k, got[k], n)
			}
		}
	}

	shown := map[string]int{"assets": 2, "assets/.hidden_pack": 1, "assets/pack": 3, "assets/kit.zip": 3, "assets/__MACOSX": 1}
	check("before", 10, 9, shown)
	put(true)
	check("after PUT true", 3, 3, map[string]int{"assets": 1, "assets/pack": 1, "assets/kit.zip": 1})
	put(false)
	check("after PUT false", 10, 9, shown)
}
