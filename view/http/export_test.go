package http_test

import (
	"encoding/json"
	"maps"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	httpview "burk/view/http"
)

// the assets the export tests send, by id.
var (
	exDoor      = idOf(kenneyKey, "Sprites/door_open.png")
	exRain      = idOf(kenneyKey, "Audio/rain.wav")
	exBlip      = idOf(extraKey, "blip.wav")
	exThunder   = idOf(soundsKey, "thunder.wav")
	exOtherDoor = idOf(otherKey, "Sprites/door_open.png")
	exPage      = idOf(kenneyKey, "Pages/index.html")
)

// items are the export items of ids, each in its kind's folder.
func items(ids ...string) []httpview.ExportItem {
	var out []httpview.ExportItem
	for _, id := range ids {
		out = append(out, httpview.ExportItem{ID: id})
	}
	return out
}

// TestGamesRoute is GET /api/games: the game picker lists the config's
// games folder, and nothing else.
func TestGamesRoute(t *testing.T) {
	t.Run("the_games_are_the_folders_of_the_games_folder_by_name", func(t *testing.T) {
		es := newExportServed(t, true)
		w := get(t, es.h, "/api/games")
		if w.Code != http.StatusOK || mediaType(w) != "application/json" {
			t.Fatalf("status %d, %s: %s, want 200 json", w.Code, w.Header().Get("Content-Type"), w.Body)
		}
		var g httpview.Games
		if err := json.Unmarshal(w.Body.Bytes(), &g); err != nil {
			t.Fatalf("not Games: %v: %s", err, w.Body)
		}
		if g.Folder != es.games {
			t.Errorf("folder %q, want the games folder %q", g.Folder, es.games)
		}
		if want := []string{"demo", "other"}; !slices.Equal(g.Games, want) {
			t.Errorf("games %q, want %q: no file, no dot folder", g.Games, want)
		}
	})

	t.Run("with_no_games_folder_it_is_a_404_saying_to_add_one_to_config.json", func(t *testing.T) {
		es := newExportServed(t, false)
		wantErrorNaming(t, get(t, es.h, "/api/games"), http.StatusNotFound, "config.json", "games")
	})
}

// TestExportRoute is POST /api/export: burk export through the same
// service, its plan json only (decisions/0007), the tray's folders checked
// as --to is.
func TestExportRoute(t *testing.T) {
	t.Run("a_dry_run_answers_the_plan_and_writes_nothing", func(t *testing.T) {
		es := newExportServed(t, true)
		p := planOf(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: items(exDoor, exThunder), DryRun: true}))
		if p.Game != "demo" || !p.DryRun {
			t.Errorf("game %q, dry_run %v, want demo, true", p.Game, p.DryRun)
		}
		want := []string{
			"new | images/door_open.png | " + exDoor + " | ",
			"new | audio/thunder.wav | " + exThunder + " | ",
		}
		if got := stepLines(p); !slices.Equal(got, want) {
			t.Errorf("plan\n%q\nwant\n%q", got, want)
		}
		if p.Steps[0].Pack != kenneyKey || p.Steps[0].Path != "Sprites/door_open.png" {
			t.Errorf("step %+v, want the asset's pack %s and path Sprites/door_open.png", p.Steps[0], kenneyKey)
		}
		if got := filesUnder(t, es.games); len(got) != 1 {
			t.Errorf("the games folder holds %q, want only notes.txt: a dry run writes nothing", slices.Sorted(maps.Keys(got)))
		}
	})

	t.Run("an_export_copies_each_file_and_writes_burk.json_and_burk.md", func(t *testing.T) {
		es := newExportServed(t, true)
		p := planOf(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: items(exDoor, exBlip)}))
		if p.DryRun {
			t.Errorf("dry_run true, want false for an export")
		}
		got := filesUnder(t, es.demo())
		if got["images/door_open.png"] != string(es.files[kenneyKey+"!/Sprites/door_open.png"]) ||
			got["audio/blip.wav"] != string(es.files[extraKey+"!/blip.wav"]) {
			t.Errorf("the game holds %q, want door_open.png and blip.wav with their packs' bytes", slices.Sorted(maps.Keys(got)))
		}
		if got["burk.md"] == "" || !strings.Contains(got["burk.md"], "images/door_open.png") {
			t.Errorf("burk.md %q, want the table naming images/door_open.png", got["burk.md"])
		}
		var files []string
		for _, f := range es.manifestOf(t) {
			files = append(files, f.File+" "+f.Pack+" "+f.Path)
		}
		want := []string{
			"audio/blip.wav " + extraKey + " blip.wav",
			"images/door_open.png " + kenneyKey + " Sprites/door_open.png",
		}
		if !slices.Equal(files, want) {
			t.Errorf("burk.json lists %q, want %q, sorted by file", files, want)
		}
	})

	t.Run("an_item's_to_puts_it_in_that_folder", func(t *testing.T) {
		es := newExportServed(t, true)
		p := planOf(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: []httpview.ExportItem{
			{ID: exDoor}, {ID: exThunder, To: "sfx/weather"}, {ID: exPage, To: "docs"},
		}}))
		want := []string{
			"new | images/door_open.png | " + exDoor + " | ",
			"new | sfx/weather/thunder.wav | " + exThunder + " | ",
			"new | docs/index.html | " + exPage + " | ",
		}
		if got := stepLines(p); !slices.Equal(got, want) {
			t.Errorf("plan\n%q\nwant\n%q", got, want)
		}
		if got := filesUnder(t, es.demo()); got["sfx/weather/thunder.wav"] == "" || got["docs/index.html"] == "" {
			t.Errorf("the game holds %q, want sfx/weather/thunder.wav and docs/index.html", slices.Sorted(maps.Keys(got)))
		}
	})

	t.Run("exported_again_everything_is_already_there", func(t *testing.T) {
		es := newExportServed(t, true)
		req := httpview.ExportRequest{Game: "demo", Items: []httpview.ExportItem{{ID: exDoor}, {ID: exThunder, To: "sfx"}}}
		planOf(t, es.exportOn(t, req))
		req.DryRun = true
		want := []string{
			"already there | images/door_open.png | " + exDoor + " | ",
			"already there | sfx/thunder.wav | " + exThunder + " | ",
		}
		if got := stepLines(planOf(t, es.exportOn(t, req))); !slices.Equal(got, want) {
			t.Errorf("plan\n%q\nwant\n%q", got, want)
		}
	})

	t.Run("a_dry_run_shows_a_conflict_with_its_owner", func(t *testing.T) {
		es := newExportServed(t, true)
		p := planOf(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: items(exDoor, exOtherDoor), DryRun: true}))
		want := []string{
			"new | images/door_open.png | " + exDoor + " | ",
			"conflict | images/door_open.png | " + exOtherDoor + " | " + kenneyKey + "!/Sprites/door_open.png",
		}
		if got := stepLines(p); !slices.Equal(got, want) {
			t.Errorf("plan\n%q\nwant\n%q", got, want)
		}
	})

	t.Run("an_item's_to_resolves_the_conflict", func(t *testing.T) {
		es := newExportServed(t, true)
		p := planOf(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: []httpview.ExportItem{
			{ID: exDoor}, {ID: exOtherDoor, To: "alt"},
		}}))
		want := []string{
			"new | images/door_open.png | " + exDoor + " | ",
			"new | alt/door_open.png | " + exOtherDoor + " | ",
		}
		if got := stepLines(p); !slices.Equal(got, want) {
			t.Errorf("plan\n%q\nwant\n%q", got, want)
		}
	})

	t.Run("a_conflict_is_refused_with_a_409_naming_its_owner_and_nothing_is_written", func(t *testing.T) {
		es := newExportServed(t, true)
		w := es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: items(exDoor, exOtherDoor)})
		wantErrorNaming(t, w, http.StatusConflict, "images/door_open.png", kenneyKey+"!/Sprites/door_open.png")
		if got := filesUnder(t, es.demo()); len(got) != 0 {
			t.Errorf("the game holds %q, want nothing written", slices.Sorted(maps.Keys(got)))
		}
	})

	for _, c := range []struct{ name, to, names string }{
		{"a_to_of_dot_dot_is_refused", "..", ".."},
		{"a_to_climbing_out_of_assets_is_refused", "../../escape", "../../escape"},
		{"an_absolute_to_is_refused", "/tmp/escape", "/tmp/escape"},
		{"a_to_of_burk.json_is_refused", "burk.json", "burk.json"},
		{"a_to_inside_burk.md_is_refused", "burk.md/x", "burk.md"},
		{"a_to_of_LICENSE.md_in_any_case_is_refused", "License.md", "LICENSE.md"},
	} {
		t.Run(c.name+"_with_a_400_and_nothing_written", func(t *testing.T) {
			es := newExportServed(t, true)
			for _, dry := range []bool{true, false} {
				w := es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: []httpview.ExportItem{
					{ID: exDoor}, {ID: exThunder, To: c.to},
				}, DryRun: dry})
				wantErrorNaming(t, w, http.StatusBadRequest, c.names, exThunder)
			}
			if got := filesUnder(t, es.games); len(got) != 1 {
				t.Errorf("the games folder holds %q, want only notes.txt", slices.Sorted(maps.Keys(got)))
			}
		})
	}

	for _, game := range []string{"/tmp/demo", "./demo", "../demo", "demo/assets", "~/demo", ".", ""} {
		t.Run("a_game_"+strings.NewReplacer("/", "_", "~", "tilde").Replace(game)+"_that_is_not_a_name_is_a_400", func(t *testing.T) {
			es := newExportServed(t, true)
			wantJSONError(t, es.exportOn(t, httpview.ExportRequest{Game: game, Items: items(exDoor), DryRun: true}), http.StatusBadRequest)
		})
	}

	t.Run("a_game_not_in_the_games_folder_is_a_404_naming_it", func(t *testing.T) {
		es := newExportServed(t, true)
		wantErrorNaming(t, es.exportOn(t, httpview.ExportRequest{Game: "nope", Items: items(exDoor)}), http.StatusNotFound, "nope")
		if got := filesUnder(t, filepath.Join(es.games, "nope")); len(got) != 0 {
			t.Errorf("made %q, want no game created", slices.Sorted(maps.Keys(got)))
		}
	})

	t.Run("an_unknown_id_is_a_404_naming_it", func(t *testing.T) {
		es := newExportServed(t, true)
		wantErrorNaming(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: items(exDoor, "zzzzzzzzzz")}), http.StatusNotFound, "zzzzzzzzzz")
		if got := filesUnder(t, es.demo()); len(got) != 0 {
			t.Errorf("the game holds %q, want nothing written", slices.Sorted(maps.Keys(got)))
		}
	})

	t.Run("no_items_is_a_400:_the_api_never_restores_a_manifest", func(t *testing.T) {
		es := newExportServed(t, true)
		wantJSONError(t, es.exportOn(t, httpview.ExportRequest{Game: "demo"}), http.StatusBadRequest)
	})

	t.Run("an_item_of_a_kind_with_no_default_folder_and_no_to_is_a_400_naming_it", func(t *testing.T) {
		es := newExportServed(t, true)
		wantErrorNaming(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: items(exPage), DryRun: true}), http.StatusBadRequest, exPage)
	})

	t.Run("an_unknown_field_is_a_400", func(t *testing.T) {
		es := newExportServed(t, true)
		w := post(t, es.h, "/api/export", `{"game":"demo","items":[{"id":"`+exDoor+`"}],"dry_run":true,"force":true}`)
		wantErrorNaming(t, w, http.StatusBadRequest, "force")
	})

	t.Run("a_body_that_is_not_json_is_a_400", func(t *testing.T) {
		es := newExportServed(t, true)
		wantJSONError(t, post(t, es.h, "/api/export", `game=demo`), http.StatusBadRequest)
	})

	t.Run("a_form_post_is_refused_by_the_guard_and_writes_nothing", func(t *testing.T) {
		es := newExportServed(t, true)
		body := `{"game":"demo","items":[{"id":"` + exDoor + `"}]}`
		wantJSONError(t, post(t, es.h, "/api/export", body, "text/plain"), http.StatusUnsupportedMediaType)
		if got := filesUnder(t, es.demo()); len(got) != 0 {
			t.Errorf("the game holds %q, want nothing written", slices.Sorted(maps.Keys(got)))
		}
	})

	t.Run("with_no_games_folder_it_is_a_404_saying_to_add_one_to_config.json", func(t *testing.T) {
		es := newExportServed(t, false)
		wantErrorNaming(t, es.exportOn(t, httpview.ExportRequest{Game: "demo", Items: items(exDoor)}), http.StatusNotFound, "config.json")
	})

	t.Run("GET_/api/export_is_not_a_route", func(t *testing.T) {
		es := newExportServed(t, true)
		if w := get(t, es.h, "/api/export"); w.Code == http.StatusOK {
			t.Errorf("GET /api/export: 200, want only POST")
		}
	})
}
