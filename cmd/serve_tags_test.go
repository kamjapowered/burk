package cmd

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// TestServeTags is decisions/0011 across both interfaces: the browser's
// PUT /api/tags and burk tag write one tags.json, in the config folder, and
// each reads what the other wrote.
func TestServeTags(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := writeSearchRoot(t, home)
	door := idOf(kenneyKey, "Sprites/door_open.png")
	tagsJSON := filepath.Join(home, ".config", "burk", "tags.json")

	// burk tag writes first, before serve starts: the index serve builds
	// holds it too.
	tag(t, root, door, "medieval")
	url := startServe(t, bin, root)

	assetTags := func(t *testing.T) []string {
		t.Helper()
		req, err := http.NewRequest(http.MethodGet, url+"/api/assets/"+door, nil)
		if err != nil {
			t.Fatal(err)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("GET /api/assets/%s: %v", door, err)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		var a struct {
			Tags []string `json:"tags"`
		}
		if res.StatusCode != http.StatusOK || json.Unmarshal(body, &a) != nil {
			t.Fatalf("GET /api/assets/%s: status %d: %s", door, res.StatusCode, body)
		}
		return a.Tags
	}

	putTags := func(t *testing.T, body string) {
		t.Helper()
		req, err := http.NewRequest(http.MethodPut, url+"/api/tags", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("PUT /api/tags: %v", err)
		}
		defer res.Body.Close()
		if b, _ := io.ReadAll(res.Body); res.StatusCode != http.StatusOK {
			t.Fatalf("PUT /api/tags %s: status %d: %s", body, res.StatusCode, b)
		}
	}

	t.Run("what_burk_tag_wrote_is_in_/api/assets", func(t *testing.T) {
		if got := assetTags(t); !reflect.DeepEqual(got, []string{"medieval"}) {
			t.Errorf("tags %q, want [medieval], as burk tag wrote them", got)
		}
	})

	t.Run("what_PUT_/api/tags_wrote_is_in_the_config_folder's_tags.json", func(t *testing.T) {
		putTags(t, `{"id":"`+door+`","words":["cozy"]}`)
		data, err := os.ReadFile(tagsJSON)
		if err != nil {
			t.Fatalf("read %s: %v", tagsJSON, err)
		}
		var tags map[string][]string
		if err := json.Unmarshal(data, &tags); err != nil {
			t.Fatalf("%s: %v", tagsJSON, err)
		}
		if got := tags[kenneyKey+"!/Sprites/door_open.png"]; !reflect.DeepEqual(got, []string{"cozy", "medieval"}) {
			t.Errorf("tags.json holds %q for the door, want [cozy medieval]: %s", got, data)
		}
	})

	t.Run("burk_info_and_search_read_what_the_browser_wrote", func(t *testing.T) {
		if out := burkOK(t, "info", door, "--root", root); !strings.Contains(out, "tags  cozy medieval\n") {
			t.Errorf("burk info:\n%s\nwant a line tags  cozy medieval", out)
		}
		if got := searchIDs(t, root, "cozy"); !reflect.DeepEqual(got, []string{door}) {
			t.Errorf("burk search cozy found %q, want only the door", got)
		}
	})

	t.Run("the_browser_reads_what_burk_tag_removed", func(t *testing.T) {
		tag(t, root, door, "medieval", "--remove")
		if got := assetTags(t); !reflect.DeepEqual(got, []string{"cozy"}) {
			t.Errorf("tags %q after burk tag --remove medieval, want [cozy]", got)
		}
	})
}
