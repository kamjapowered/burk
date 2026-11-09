package cmd

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// apiDo sends method target to the serve at base, a json body when body is
// not "", and returns the status and the answer.
func apiDo(t *testing.T, base, method, target, body string) (int, []byte) {
	t.Helper()
	var r io.Reader
	if body != "" {
		r = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, base+target, r)
	if err != nil {
		t.Fatal(err)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, target, err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, b
}

// packTarget is the api path of the pack with key, its key one escaped path
// segment, then rest.
func packTarget(key string, rest ...string) string {
	return strings.Join(append([]string{"/api/packs/" + url.PathEscape(key)}, rest...), "/")
}

// apiPack is GET /api/packs/{key} at base as a json object, without its
// ids: what is left must be burk info <key> --json's pack.
func apiPack(t *testing.T, base, key string) map[string]any {
	t.Helper()
	status, body := apiDo(t, base, http.MethodGet, packTarget(key), "")
	if status != http.StatusOK {
		t.Fatalf("GET %s: status %d: %s", packTarget(key), status, body)
	}
	var p map[string]any
	if err := json.Unmarshal(body, &p); err != nil {
		t.Fatalf("GET %s: %v: %s", packTarget(key), err, body)
	}
	if _, ok := p["ids"]; !ok {
		t.Errorf("GET %s: %s, want ids: each named file's asset id", packTarget(key), body)
	}
	delete(p, "ids")
	return p
}

// cliPack is burk info <key> --json's pack on root, as a json object.
func cliPack(t *testing.T, root, key string) map[string]any {
	t.Helper()
	out := burkOK(t, "info", key, "--json", "--root", root)
	var doc struct {
		Pack map[string]any `json:"pack"`
	}
	if err := json.Unmarshal([]byte(out), &doc); err != nil || doc.Pack == nil {
		t.Fatalf("burk info %s --json printed %q (%v), want a pack document", key, out, err)
	}
	return doc.Pack
}

// wantSamePack fails unless the api's pack and burk info --json's are the
// same document, but for the api's ids.
func wantSamePack(t *testing.T, base, root, key string) {
	t.Helper()
	api, cli := apiPack(t, base, key), cliPack(t, root, key)
	if !reflect.DeepEqual(api, cli) {
		a, _ := json.Marshal(api)
		c, _ := json.Marshal(cli)
		t.Errorf("GET %s answered\n%s\nwant burk info %s --json's pack\n%s", packTarget(key), a, key, c)
	}
}

// TestServePackInfo: /api/packs/{key} is burk info <pack> --json's pack,
// field for field, for a top-level zip, a folder, a nested zip, and a
// nested key with spaces and a cp437 character.
func TestServePackInfo(t *testing.T) {
	bin := buildBurk(t)

	t.Run("each_pack_of_the_licence_root", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		base := startServe(t, bin, root)
		for _, key := range []string{licKenney, licBonus, licPSX, licSounds} {
			wantSamePack(t, base, root, key)
		}
	})

	t.Run("a_nested_key_with_spaces_and_a_cp437_character", func(t *testing.T) {
		home := isolate(t)
		root := writeCP437Root(t, home)
		base := startServe(t, bin, root)
		wantSamePack(t, base, root, cpNestedKey)
		wantSamePack(t, base, root, cpOldKey)
	})
}

// TestServeLicence is one licences.json across both interfaces: what burk
// licence confirms the browser shows, what PUT /api/packs/{key}/licence
// confirms burk info shows, each through the same service, in the same
// temp config.
func TestServeLicence(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := writeLicenceRoot(t, home)
	base := startServe(t, bin, root)

	t.Run("what_burk_licence_confirmed_is_in_/api/packs", func(t *testing.T) {
		confirm(t, root, licKenney, "--file", "License.txt", "--label", "CC0")
		p := apiPack(t, base, licKenney)
		want := map[string]any{"file": "License.txt", "label": "CC0"}
		if !reflect.DeepEqual(p["licence"], want) {
			t.Errorf("licence %v, want %v, as burk licence wrote it", p["licence"], want)
		}
		if _, ok := p["candidates"]; ok {
			t.Errorf("candidates %v, want none once confirmed", p["candidates"])
		}
	})

	t.Run("what_the_browser_confirmed_is_in_the_same_licences.json", func(t *testing.T) {
		status, body := apiDo(t, base, http.MethodPut, packTarget(licBonus, "licence"), `{"none":true,"label":"itch.io personal + commercial"}`)
		if status != http.StatusOK {
			t.Fatalf("PUT licence: status %d: %s", status, body)
		}
		want := `{
  "assets/kenney.zip": {
    "file": "License.txt",
    "label": "CC0"
  },
  "assets/kenney.zip!/Extra/bonus.zip": {
    "none": true,
    "label": "itch.io personal + commercial"
  }
}
`
		if got := licencesFile(t, home); got != want {
			t.Errorf("licences.json holds\n%s\nwant\n%s", got, want)
		}
	})

	t.Run("burk_info_reads_what_the_browser_confirmed", func(t *testing.T) {
		out := burkOK(t, "info", licBonus, "--root", root)
		if !strings.HasSuffix(out, "licence  none\nlabel  itch.io personal + commercial\n") {
			t.Errorf("burk info %s:\n%s\nwant it to end with licence none and its label", licBonus, out)
		}
	})

	t.Run("the_browser_replaces_what_burk_licence_confirmed", func(t *testing.T) {
		status, body := apiDo(t, base, http.MethodPut, packTarget(licKenney, "licence"), `{"file":"Docs/readme.md"}`)
		if status != http.StatusOK {
			t.Fatalf("PUT licence: status %d: %s", status, body)
		}
		if out := burkOK(t, "info", licKenney, "--root", root); !strings.HasSuffix(out, "licence  Docs/readme.md\n") {
			t.Errorf("burk info %s:\n%s\nwant it to end with licence  Docs/readme.md, no label", licKenney, out)
		}
		wantSamePack(t, base, root, licKenney)
	})

	t.Run("a_file_not_in_the_pack_is_a_400_naming_it", func(t *testing.T) {
		before := licencesFile(t, home)
		status, body := apiDo(t, base, http.MethodPut, packTarget(licPSX, "licence"), `{"file":"LICENSE.txt"}`)
		if status != http.StatusBadRequest || !strings.Contains(string(body), "LICENSE.txt") {
			t.Errorf("PUT a file not in the pack: status %d: %s, want 400 naming LICENSE.txt", status, body)
		}
		if after := licencesFile(t, home); after != before {
			t.Errorf("licences.json changed:\n%s\nwant it as it was:\n%s", after, before)
		}
	})
}

// TestServePackTags is decisions/0011 for a pack across both interfaces:
// burk tag <pack> and PUT /api/packs/{key}/tags write one tags.json, and
// the pack's words apply to its assets and its nested zips' in burk search
// --tag and in /api/search?tag=.
func TestServePackTags(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := writeLicenceRoot(t, home)
	base := startServe(t, bin, root)
	kenneyAssets := idsOf(licKenney+"!/License.txt", licKenney+"!/Docs/readme.md", licKenney+"!/Docs/notes.txt",
		licKenney+"!/Sprites/door.png", licBonus+"!/terms.pdf", licBonus+"!/click.ogg")

	t.Run("what_burk_tag_wrote_is_in_/api/packs", func(t *testing.T) {
		tag(t, root, licKenney, "medieval")
		if got := apiPack(t, base, licKenney)["tags"]; !reflect.DeepEqual(got, []any{"medieval"}) {
			t.Errorf("tags %v, want [medieval], as burk tag wrote them", got)
		}
	})

	t.Run("what_the_browser_wrote_is_in_tags.json_and_burk_info", func(t *testing.T) {
		status, body := apiDo(t, base, http.MethodPut, packTarget(licKenney, "tags"), `{"words":["cozy"]}`)
		if status != http.StatusOK {
			t.Fatalf("PUT tags: status %d: %s", status, body)
		}
		if out := burkOK(t, "info", licKenney, "--root", root); !strings.Contains(out, "tags  cozy medieval\n") {
			t.Errorf("burk info %s:\n%s\nwant a line tags  cozy medieval", licKenney, out)
		}
		wantSamePack(t, base, root, licKenney)
	})

	t.Run("burk_search_--tag_finds_the_pack's_assets_and_its_nested_zip's", func(t *testing.T) {
		if got := searchIDs(t, root, "--tag", "cozy"); !slices.Equal(got, kenneyAssets) {
			t.Errorf("burk search --tag cozy: %q, want kenney's and bonus's %q", got, kenneyAssets)
		}
	})

	t.Run("/api/search?tag=_finds_the_same", func(t *testing.T) {
		status, body := apiDo(t, base, http.MethodGet, "/api/search?tag=cozy&limit=100", "")
		var page struct {
			Hits []struct {
				ID string `json:"id"`
			} `json:"hits"`
		}
		if status != http.StatusOK || json.Unmarshal(body, &page) != nil {
			t.Fatalf("GET /api/search?tag=cozy: status %d: %s", status, body)
		}
		var got []string
		for _, h := range page.Hits {
			got = append(got, h.ID)
		}
		slices.Sort(got)
		if !slices.Equal(got, kenneyAssets) {
			t.Errorf("/api/search?tag=cozy: %q, want %q", got, kenneyAssets)
		}
	})

	t.Run("the_browser_removes_what_burk_tag_added", func(t *testing.T) {
		status, body := apiDo(t, base, http.MethodPut, packTarget(licKenney, "tags"), `{"words":["medieval"],"remove":true}`)
		if status != http.StatusOK {
			t.Fatalf("PUT tags remove: status %d: %s", status, body)
		}
		if out := burkOK(t, "info", licKenney, "--root", root); !strings.Contains(out, "tags  cozy\n") {
			t.Errorf("burk info %s:\n%s\nwant a line tags  cozy", licKenney, out)
		}
	})
}

// TestSearchPackAlone: the pack page's grid is burk search --pack <key>
// with no word, every asset of the pack and of the zips nested in it.
func TestSearchPackAlone(t *testing.T) {
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"a_pack_key_alone_lists_its_assets_and_its_nested_zip's", []string{"--pack", licKenney},
			idsOf(licKenney+"!/License.txt", licKenney+"!/Docs/readme.md", licKenney+"!/Docs/notes.txt",
				licKenney+"!/Sprites/door.png", licBonus+"!/terms.pdf", licBonus+"!/click.ogg")},
		{"a_nested_pack_alone_lists_its_own", []string{"--pack", licBonus},
			idsOf(licBonus+"!/terms.pdf", licBonus+"!/click.ogg")},
		{"a_pack_name_alone", []string{"--pack", "psx-nature"},
			idsOf(licPSX+"!/Textures/moss.png", licPSX+"!/CREDITS.md")},
		{"a_folder_alone_without_the_zip_inside_it", []string{"--pack", licSounds},
			idsOf(licSounds+"!/rain.wav", licSounds+"!/credits.txt")},
		{"a_pack_and_a_kind", []string{"--pack", licKenney, "--type", "audio"},
			idsOf(licBonus + "!/click.ogg")},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			if got := searchIDs(t, root, c.args...); !slices.Equal(got, c.want) {
				t.Errorf("burk search %s: %q, want %q", strings.Join(c.args, " "), got, c.want)
			}
		})
	}

	t.Run("the_plain_text_lists_each_asset_once", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		out := burkOK(t, "search", "--pack", licBonus, "--root", root)
		if got := hitIDs(out); !slices.Equal(got, idsOf(licBonus+"!/terms.pdf", licBonus+"!/click.ogg")) {
			t.Errorf("burk search --pack %s printed\n%s\nwant its 2 assets", licBonus, out)
		}
	})

	t.Run("an_unknown_pack_alone_is_an_error_naming_it", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		_, err := run(t, "search", "--pack", "nope", "--root", root)
		if err == nil || !strings.Contains(err.Error(), `"nope"`) {
			t.Errorf("burk search --pack nope: %v, want an error naming it", err)
		}
	})
}
