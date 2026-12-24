package http_test

import (
	"encoding/json"
	"net/http"
	"path/filepath"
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

// TestUnreadableOverHTTP serves a root whose bad.zip appears broken after
// the first index, so the handler's own refresh meets it.
func TestUnreadableOverHTTP(t *testing.T) {
	setup := func(t *testing.T) http.Handler {
		t.Helper()
		root := filepath.Join(t.TempDir(), "assets")
		testkit.WriteZip(t, filepath.Join(root, "good.zip"), testkit.File{Path: "door.png", Data: testkit.PNG(t, 4, 4)})
		st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { st.Close() })
		config := t.TempDir()
		x := service.NewIndex(packfs.Opener{}, st).
			WithCache(packfs.NewLRU(1 << 20)).
			WithLicences(conf.LicenceFile(filepath.Join(config, "licences.json"))).
			WithTags(conf.TagFile(filepath.Join(config, "tags.json")))
		roots, err := model.NewRoots([]string{root})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := x.Run(roots, false); err != nil {
			t.Fatal(err)
		}
		testkit.WriteFiles(t, root, testkit.File{Path: "bad.zip", Data: []byte("junk")})
		return httpview.NewHandler(x, roots, fstest.MapFS{"index.html": {Data: []byte("x")}})
	}
	decode := func(t *testing.T, h http.Handler, url string, into any) {
		t.Helper()
		w := get(t, h, url)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s, want 200", url, w.Code, w.Body)
		}
		if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
			t.Fatalf("GET %s: %v", url, err)
		}
	}
	t.Run("the_pack_list_and_the_pack_carry_the_error_healthy_ones_do_not", func(t *testing.T) {
		h := setup(t)
		var packs []map[string]any
		decode(t, h, "/api/packs", &packs)
		if len(packs) != 2 {
			t.Fatalf("/api/packs = %v, want bad.zip and good.zip", packs)
		}
		if why, _ := packs[0]["error"].(string); why == "" {
			t.Errorf("/api/packs gives %v no error", packs[0])
		}
		if _, ok := packs[1]["error"]; ok {
			t.Errorf("/api/packs gives the healthy %v an error", packs[1])
		}
		var bad, good map[string]any
		decode(t, h, packURL("assets/bad.zip"), &bad)
		decode(t, h, packURL("assets/good.zip"), &good)
		if why, _ := bad["error"].(string); why == "" {
			t.Errorf("the pack %v has no error", bad)
		}
		if _, ok := good["error"]; ok {
			t.Errorf("the healthy pack %v has an error", good)
		}
	})
	t.Run("search_and_previews_of_healthy_packs_still_work", func(t *testing.T) {
		h := setup(t)
		var res struct{ Hits []struct{ ID string } }
		decode(t, h, "/api/search?q=door", &res)
		if len(res.Hits) != 1 {
			t.Fatalf("search door has %d hits, want 1", len(res.Hits))
		}
		if w := get(t, h, "/raw/"+res.Hits[0].ID); w.Code != http.StatusOK {
			t.Errorf("GET /raw of a healthy asset = %d, want 200", w.Code)
		}
	})
}
