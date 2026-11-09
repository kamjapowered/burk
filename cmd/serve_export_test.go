package cmd

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"
)

// exportBody is POST /api/export's body for ids into game, each in its
// kind's folder.
func exportBody(game string, dryRun bool, ids ...string) string {
	type item struct {
		ID string `json:"id"`
	}
	req := struct {
		Game   string `json:"game"`
		Items  []item `json:"items"`
		DryRun bool   `json:"dry_run"`
	}{Game: game, DryRun: dryRun}
	for _, id := range ids {
		req.Items = append(req.Items, item{ID: id})
	}
	b, _ := json.Marshal(req)
	return string(b)
}

// asJSON is b decoded as any json document, failing t when it is not one.
func asJSON(t *testing.T, b []byte) any {
	t.Helper()
	var v any
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatalf("not json: %v: %s", err, b)
	}
	return v
}

// TestServeExport is the export tray's api against burk export: one
// service, one flock, one manifest, in the temp home's config and games
// folder.
func TestServeExport(t *testing.T) {
	bin := buildBurk(t)

	t.Run("the_api's_dry_run_is_burk_export_--dry-run_--json's_plan", func(t *testing.T) {
		home := setupExport(t)
		url := startServe(t, bin, filepath.Join(home, "assets"))
		ids := []string{exDoor, exClick, exRain, exOtherDoor}
		cli, stderr, _ := runBoth(t, append([]string{"export", "demo", "--dry-run", "--json"}, ids...)...)
		status, api := apiDo(t, url, http.MethodPost, "/api/export", exportBody("demo", true, ids...))
		if status != http.StatusOK {
			t.Fatalf("POST /api/export dry run: status %d: %s", status, api)
		}
		if got, want := asJSON(t, api), asJSON(t, []byte(cli)); !reflect.DeepEqual(got, want) {
			t.Errorf("the api planned\n%s\nburk export --dry-run --json planned\n%s%s", api, cli, stderr)
		}
		if tree(t, gameAssets(home)) != nil {
			t.Errorf("a dry run wrote %q", tree(t, gameAssets(home)))
		}
	})

	t.Run("exported_through_the_api_burk_export_demo_restores_nothing:_everything_is_already_there", func(t *testing.T) {
		home := setupExport(t)
		url := startServe(t, bin, filepath.Join(home, "assets"))
		if status, body := apiDo(t, url, http.MethodPost, "/api/export", exportBody("demo", false, exportAll...)); status != http.StatusOK {
			t.Fatalf("POST /api/export: status %d: %s", status, body)
		}
		for file, want := range exportedFiles {
			if got := readFile(t, filepath.Join(gameAssets(home), filepath.FromSlash(file))); got != want {
				t.Errorf("%s holds %q, want %q", file, got, want)
			}
		}
		out := lines(export(t, "demo"))
		if len(out) != len(exportAll) {
			t.Fatalf("burk export demo printed %q, want one line per exported asset", out)
		}
		for _, line := range out {
			if !strings.HasPrefix(line, "already there  ") {
				t.Errorf("burk export demo: %q, want already there", line)
			}
		}
	})

	t.Run("the_api_writes_the_manifest_burk_export_writes:_burk.json_and_burk.md_alike", func(t *testing.T) {
		home := setupExport(t)
		mkdir(t, filepath.Join(home, "games", "demo2"))
		url := startServe(t, bin, filepath.Join(home, "assets"))
		if status, body := apiDo(t, url, http.MethodPost, "/api/export", exportBody("demo", false, exportAll...)); status != http.StatusOK {
			t.Fatalf("POST /api/export: status %d: %s", status, body)
		}
		export(t, append([]string{"demo2"}, exportAll...)...)
		cliAssets := filepath.Join(home, "games", "demo2", "assets")
		for _, name := range []string{"burk.json", "burk.md"} {
			api, cli := readFile(t, filepath.Join(gameAssets(home), name)), readFile(t, filepath.Join(cliAssets, name))
			if api == "" || api != cli {
				t.Errorf("the api's %s\n%s\nburk export's\n%s", name, api, cli)
			}
		}
		if !strings.Contains(readFile(t, filepath.Join(gameAssets(home), "burk.json")), "CC0") {
			t.Errorf("burk.json names no licence label CC0: the api must record licences.json's, as burk export does")
		}
	})

	t.Run("a_conflict_through_the_api_is_refused_and_nothing_is_written", func(t *testing.T) {
		home := setupExport(t)
		export(t, "demo", exDoor)
		before := tree(t, gameAssets(home))
		url := startServe(t, bin, filepath.Join(home, "assets"))
		status, body := apiDo(t, url, http.MethodPost, "/api/export", exportBody("demo", false, exClick, exOtherDoor))
		if status != http.StatusConflict || !strings.Contains(string(body), "assets/kenney.zip!/Sprites/door.png") {
			t.Errorf("POST /api/export: status %d: %s, want 409 naming the owner assets/kenney.zip!/Sprites/door.png", status, body)
		}
		if after := tree(t, gameAssets(home)); !slices.Equal(after, before) {
			t.Errorf("a refused export changed the game:\nbefore %q\nafter  %q", before, after)
		}
	})

	t.Run("the_api_waits_for_the_game's_flock_as_burk_export_does", func(t *testing.T) {
		home := setupExport(t)
		url := startServe(t, bin, filepath.Join(home, "assets"))
		dir, err := os.Open(filepath.Join(home, "games", "demo"))
		if err != nil {
			t.Fatal(err)
		}
		defer dir.Close()
		if err := syscall.Flock(int(dir.Fd()), syscall.LOCK_EX); err != nil {
			t.Fatal(err)
		}
		answered := make(chan int, 1)
		go func() {
			res, err := http.Post(url+"/api/export", "application/json", strings.NewReader(exportBody("demo", false, exDoor)))
			if err != nil {
				answered <- 0
				return
			}
			res.Body.Close()
			answered <- res.StatusCode
		}()
		select {
		case status := <-answered:
			t.Fatalf("POST /api/export answered %d while the game was locked, want it to wait for the lock", status)
		case <-time.After(500 * time.Millisecond):
		}
		if readFile(t, filepath.Join(gameAssets(home), "images", "door.png")) != "" {
			t.Errorf("wrote images/door.png while the game was locked")
		}
		if err := syscall.Flock(int(dir.Fd()), syscall.LOCK_UN); err != nil {
			t.Fatal(err)
		}
		select {
		case status := <-answered:
			if status != http.StatusOK {
				t.Errorf("POST /api/export: status %d after the lock was released, want 200", status)
			}
		case <-time.After(10 * time.Second):
			t.Fatalf("POST /api/export did not answer within 10 s of the lock's release")
		}
		wantDoorIn(t, filepath.Join(home, "games", "demo"))
	})

	t.Run("the_game_picker_lists_the_config's_games_folder", func(t *testing.T) {
		home := setupExport(t)
		mkdir(t, filepath.Join(home, "games", "another"))
		url := startServe(t, bin, filepath.Join(home, "assets"))
		status, body := apiDo(t, url, http.MethodGet, "/api/games", "")
		var g struct {
			Folder string   `json:"folder"`
			Games  []string `json:"games"`
		}
		if status != http.StatusOK || json.Unmarshal(body, &g) != nil {
			t.Fatalf("GET /api/games: status %d: %s", status, body)
		}
		if g.Folder != filepath.Join(home, "games") || !slices.Equal(g.Games, []string{"another", "demo"}) {
			t.Errorf("GET /api/games = %+v, want %s: another, demo", g, filepath.Join(home, "games"))
		}
	})

	t.Run("serve_with_no_games_folder_in_config.json_still_serves_and_its_api_says_to_add_one", func(t *testing.T) {
		home := setupExport(t)
		writeConfig(t, home, `{"roots": ["~/assets"]}`)
		url := startServe(t, bin, filepath.Join(home, "assets"))
		for _, req := range []struct{ method, target, body string }{
			{http.MethodGet, "/api/games", ""},
			{http.MethodPost, "/api/export", exportBody("demo", true, exDoor)},
		} {
			status, body := apiDo(t, url, req.method, req.target, req.body)
			if status != http.StatusNotFound || !strings.Contains(string(body), "config.json") {
				t.Errorf("%s %s: status %d: %s, want 404 saying to add games to config.json", req.method, req.target, status, body)
			}
		}
		if status, body := apiDo(t, url, http.MethodGet, "/api/packs", ""); status != http.StatusOK {
			t.Errorf("GET /api/packs: status %d: %s, want serve to work without a games folder", status, body)
		}
	})
}
