package http_test

import (
	"encoding/json"
	"maps"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"testing"

	httpview "burk/view/http"
)

// TestExportRefusals are the refusals that come late, from the game's
// folder on disk or from a byte no file system takes: each is a 400, as
// every refusal is, and writes nothing.
func TestExportRefusals(t *testing.T) {
	t.Run("a_folder_symlinked_out_of_assets_is_a_400_and_nothing_is_written", func(t *testing.T) {
		es := newExportServed(t, true)
		elsewhere := t.TempDir()
		if err := os.MkdirAll(es.demo(), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(elsewhere, filepath.Join(es.demo(), "esc")); err != nil {
			t.Fatal(err)
		}
		w := es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: []httpview.ExportItem{{ID: exDoor, To: "esc"}}})
		wantErrorNaming(t, w, http.StatusBadRequest, "outside the game's assets folder")
		if got := filesUnder(t, elsewhere); len(got) != 0 {
			t.Errorf("wrote %q outside the game", slices.Sorted(maps.Keys(got)))
		}
		for _, name := range []string{"burk.json", "burk.md"} {
			if _, err := os.Lstat(filepath.Join(es.demo(), name)); err == nil {
				t.Errorf("wrote %s, want nothing written", name)
			}
		}
	})

	for _, c := range []struct {
		name string
		req  httpview.ExportRequest
	}{
		{"a_nul_in_a_to", httpview.ExportRequest{Game: "demo", Items: []httpview.ExportItem{{ID: exDoor, To: "sfx\x00x"}}}},
		{"a_nul_in_the_game", httpview.ExportRequest{Game: "de\x00mo", Items: items(exDoor)}},
	} {
		t.Run(c.name+"_is_a_400_and_nothing_is_written", func(t *testing.T) {
			es := newExportServed(t, true)
			wantJSONError(t, es.exportOn(t, c.req), http.StatusBadRequest)
			if got := filesUnder(t, es.games); len(got) != 1 {
				t.Errorf("the games folder holds %q, want only notes.txt", slices.Sorted(maps.Keys(got)))
			}
		})
	}
}

// TestTrailingBytes is every json write route refusing a body with more
// after its json document: one body, one request.
func TestTrailingBytes(t *testing.T) {
	es := newExportServed(t, true)
	export, _ := json.Marshal(httpview.ExportRequest{Game: "demo", Items: items(exDoor)})
	pack := "/api/packs/" + url.PathEscape(kenneyKey)
	for _, c := range []struct{ name, method, target, body string }{
		{"POST_/api/export", http.MethodPost, "/api/export", string(export) + ` {"game":"other"}`},
		{"PUT_/api/tags", http.MethodPut, "/api/tags", `{"id":"` + exDoor + `","words":["ui"]} x`},
		{"PUT_licence", http.MethodPut, pack + "/licence", `{"none":true}{}`},
		{"PUT_pack_tags", http.MethodPut, pack + "/tags", `{"words":["ui"]} []`},
	} {
		t.Run(c.name+"_with_bytes_after_the_json_is_a_400", func(t *testing.T) {
			w := post(t, es.h, c.target, c.body)
			if c.method == http.MethodPut {
				w = put(t, es.h, c.target, c.body)
			}
			wantJSONError(t, w, http.StatusBadRequest)
		})
	}
	if got := filesUnder(t, es.demo()); len(got) != 0 {
		t.Errorf("the game holds %q, want nothing written", slices.Sorted(maps.Keys(got)))
	}
}
