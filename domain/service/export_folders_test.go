package service

import (
	"errors"
	"hash/crc32"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"burk/domain/model"
)

// TestPlanFolders is the export tray's target paths: each asset's own
// folder, which takes the place of --to for it, under Plan's rules.
func TestPlanFolders(t *testing.T) {
	door := planAsset("assets/kenney.zip", "Sprites/Forest/door.png", 0x11111111, 120)
	otherDoor := planAsset("assets/other.zip", "door.png", 0x22222222, 80)
	click := planAsset("assets/kenney.zip!/Extra/bonus.zip", "click.ogg", 0x33333333, 9)

	cases := []struct {
		name      string
		selection []model.Asset
		to        string
		folders   map[string]string
		manifest  []model.ManifestFile
		disk      map[string]model.FileSum
		want      []string
	}{
		{"an_asset's_own_folder_takes_the_place_of_to",
			[]model.Asset{door, click}, "ui", map[string]string{click.ID: "sfx"}, nil, nil,
			[]string{
				"new | ui/door.png | " + door.Locator + " | ",
				"new | sfx/click.ogg | " + click.Locator + " | ",
			}},
		{"an_asset_with_no_folder_of_its_own_goes_to_its_kind's",
			[]model.Asset{door, click}, "", map[string]string{door.ID: "props/doors"}, nil, nil,
			[]string{
				"new | props/doors/door.png | " + door.Locator + " | ",
				"new | audio/click.ogg | " + click.Locator + " | ",
			}},
		{"two_assets_with_one_base_name_in_two_folders_do_not_conflict",
			[]model.Asset{door, otherDoor}, "", map[string]string{otherDoor.ID: "alt"}, nil, nil,
			[]string{
				"new | images/door.png | " + door.Locator + " | ",
				"new | alt/door.png | " + otherDoor.Locator + " | ",
			}},
		{"two_assets_with_one_base_name_in_one_folder_conflict_naming_the_first",
			[]model.Asset{door, otherDoor}, "", map[string]string{door.ID: "alt", otherDoor.ID: "alt"}, nil, nil,
			[]string{
				"new | alt/door.png | " + door.Locator + " | ",
				"conflict | alt/door.png | " + otherDoor.Locator + " | " + door.Locator,
			}},
		{"an_own_folder_resolves_a_conflict_with_the_manifest",
			[]model.Asset{otherDoor}, "", map[string]string{otherDoor.ID: "alt"},
			[]model.ManifestFile{manifestFile("images/door.png", door)},
			map[string]model.FileSum{"images/door.png": sumOf(door)},
			[]string{"new | alt/door.png | " + otherDoor.Locator + " | "}},
		{"an_own_folder_onto_a_file_burk_did_not_export_is_a_conflict",
			[]model.Asset{door}, "", map[string]string{door.ID: "art"}, nil,
			map[string]model.FileSum{"art/door.png": {Size: 3, CRC32: 0x99999999}},
			[]string{"conflict | art/door.png | " + door.Locator + " | "}},
		{"an_asset_in_the_manifest_stays_at_its_file_whatever_its_folder",
			[]model.Asset{door}, "", map[string]string{door.ID: "ui"},
			[]model.ManifestFile{manifestFile("props/door.png", door)},
			map[string]model.FileSum{"props/door.png": sumOf(door)},
			[]string{"already there | props/door.png | " + door.Locator + " | "}},
		{"no_folders_is_plan_with_to",
			[]model.Asset{door, click}, "ui/sfx", nil, nil, nil,
			[]string{
				"new | ui/sfx/door.png | " + door.Locator + " | ",
				"new | ui/sfx/click.ogg | " + click.Locator + " | ",
			}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			steps := PlanFolders(c.selection, c.to, c.folders, model.Manifest{Files: c.manifest}, c.disk)
			var got []string
			for _, s := range steps {
				got = append(got, stepLine(s))
			}
			if !slices.Equal(got, c.want) {
				t.Errorf("PlanFolders planned\n%q\nwant\n%q", got, c.want)
			}
		})
	}
}

// TestCheckExportArgsFolders is model.CheckFile on each asset's own folder,
// as on --to: the tray's edits are refused by the rules the cli's are.
func TestCheckExportArgsFolders(t *testing.T) {
	const id = "a1b2c3d4e5"
	refused := []struct{ name, folder string }{
		{"dot_dot_is_refused", ".."},
		{"a_folder_climbing_out_is_refused", "../up"},
		{"a_folder_climbing_out_after_a_name_is_refused", "sfx/../../up"},
		{"an_absolute_folder_is_refused", "/tmp/elsewhere"},
		{"dot_the_assets_folder_itself_is_refused", "."},
		{"burk.json_is_refused", "burk.json"},
		{"a_folder_inside_burk.md_is_refused", "burk.md/sfx"},
		{"LICENSE.md_in_any_case_is_refused", "license.MD"},
	}
	for _, c := range refused {
		t.Run(c.name, func(t *testing.T) {
			_, err := CheckExportArgs(ExportRequest{Game: "demo", IDs: []string{id}, Folders: map[string]string{id: c.folder}})
			if err == nil {
				t.Fatalf("CheckExportArgs took folder %q, want it refused", c.folder)
			}
			if !strings.Contains(err.Error(), id) || !strings.Contains(err.Error(), c.folder) {
				t.Errorf("error %q, want it to name the asset %s and the folder %q", err, id, c.folder)
			}
		})
	}
	for _, folder := range []string{"sfx", "sfx/ui", "sfx/", "./sfx", ""} {
		t.Run("the_folder_"+strings.ReplaceAll(folder, "/", "_")+"_is_taken", func(t *testing.T) {
			if _, err := CheckExportArgs(ExportRequest{Game: "demo", IDs: []string{id}, Folders: map[string]string{id: folder}}); err != nil {
				t.Errorf("CheckExportArgs refused folder %q: %v", folder, err)
			}
		})
	}
}

// folderExport is an Export of the folder pack sounds (rain.wav,
// thunder.wav, credits.txt) into a game held in memory.
type folderExport struct {
	x                      *Index
	game                   *memGame
	rain, thunder, credits model.Asset
}

func newFolderExport(t *testing.T) folderExport {
	t.Helper()
	pack := model.Pack{Key: "assets/sounds", Name: "sounds", Kind: model.PackFolder, Path: "sounds"}
	files := fstest.MapFS{}
	assets := map[string]model.Asset{}
	of := func(name, data string) model.Asset {
		a := model.NewAsset(pack.Key, name, int64(len(data)))
		a.CRC32, a.HasCRC32 = crc32.ChecksumIEEE([]byte(data)), true
		files["sounds/"+name] = &fstest.MapFile{Data: []byte(data)}
		assets[a.ID] = a
		return a
	}
	e := folderExport{
		rain:    of("rain.wav", "RIFF rain"),
		thunder: of("thunder.wav", "RIFF thunder"),
		credits: of("credits.txt", "rain by someone"),
		game:    &memGame{files: map[string][]byte{}},
	}
	e.x = NewIndex(mapOpener{files}, exportIndex{pack: pack, assets: assets}).
		WithLicences(noLicences{}).WithGames(e.game)
	return e
}

func (e folderExport) export(req ExportRequest) ([]Step, error) {
	req.Game = "demo"
	return e.x.Export([]model.Root{{Name: "assets", Path: "/assets"}}, req)
}

// manifestFiles are the files the game's manifest records, sorted.
func (e folderExport) manifestFiles() []string {
	if e.game.manifest == nil {
		return nil
	}
	var files []string
	for _, f := range e.game.manifest.Files {
		files = append(files, f.File)
	}
	slices.Sort(files)
	return files
}

// writtenFiles are the files written into the game, sorted.
func (e folderExport) writtenFiles() []string {
	var files []string
	for f := range e.game.files {
		files = append(files, f)
	}
	slices.Sort(files)
	return files
}

func TestExportFolders(t *testing.T) {
	t.Run("each_asset_lands_in_its_own_folder_and_the_manifest_records_it_there", func(t *testing.T) {
		e := newFolderExport(t)
		_, err := e.export(ExportRequest{
			IDs:     []string{e.rain.ID, e.thunder.ID},
			Folders: map[string]string{e.rain.ID: "sfx/weather"},
		})
		if err != nil {
			t.Fatalf("Export: %v", err)
		}
		want := []string{"audio/thunder.wav", "sfx/weather/rain.wav"}
		if got := e.writtenFiles(); !slices.Equal(got, want) {
			t.Errorf("wrote %q, want %q", got, want)
		}
		if got := e.manifestFiles(); !slices.Equal(got, want) {
			t.Errorf("the manifest records %q, want %q", got, want)
		}
	})

	t.Run("a_folder_is_cleaned_as_to_is", func(t *testing.T) {
		e := newFolderExport(t)
		if _, err := e.export(ExportRequest{IDs: []string{e.rain.ID}, Folders: map[string]string{e.rain.ID: "./sfx/"}}); err != nil {
			t.Fatalf("Export: %v", err)
		}
		if got, want := e.writtenFiles(), []string{"sfx/rain.wav"}; !slices.Equal(got, want) {
			t.Errorf("wrote %q, want %q", got, want)
		}
	})

	t.Run("an_asset_of_a_kind_with_no_default_folder_goes_to_its_own", func(t *testing.T) {
		e := newFolderExport(t)
		if _, err := e.export(ExportRequest{IDs: []string{e.credits.ID}, Folders: map[string]string{e.credits.ID: "docs"}}); err != nil {
			t.Fatalf("Export: %v, want credits.txt taken with a folder of its own", err)
		}
		if got, want := e.writtenFiles(), []string{"docs/credits.txt"}; !slices.Equal(got, want) {
			t.Errorf("wrote %q, want %q", got, want)
		}
	})

	t.Run("an_asset_of_a_kind_with_no_default_folder_and_none_of_its_own_is_refused", func(t *testing.T) {
		e := newFolderExport(t)
		_, err := e.export(ExportRequest{
			IDs:     []string{e.rain.ID, e.credits.ID},
			Folders: map[string]string{e.rain.ID: "sfx"},
		})
		if err == nil || !strings.Contains(err.Error(), e.credits.ID) {
			t.Errorf("Export = %v, want it refused naming %s", err, e.credits.ID)
		}
		if len(e.game.files) > 0 || e.game.manifest != nil {
			t.Errorf("wrote %q and a manifest %v, want nothing written", e.writtenFiles(), e.game.manifest)
		}
	})

	t.Run("a_refused_folder_writes_nothing", func(t *testing.T) {
		e := newFolderExport(t)
		_, err := e.export(ExportRequest{
			IDs:     []string{e.rain.ID, e.thunder.ID},
			Folders: map[string]string{e.thunder.ID: "burk.json"},
		})
		if err == nil || !strings.Contains(err.Error(), "burk.json") {
			t.Errorf("Export = %v, want it refused naming burk.json", err)
		}
		if len(e.game.files) > 0 || e.game.manifest != nil {
			t.Errorf("wrote %q and a manifest %v, want nothing written", e.writtenFiles(), e.game.manifest)
		}
	})

	t.Run("a_conflict_between_two_folders_writes_nothing", func(t *testing.T) {
		e := newFolderExport(t)
		e.game.files["sfx/rain.wav"] = []byte("someone else's rain")
		e.game.manifest = &model.Manifest{Files: []model.ManifestFile{{
			File: "sfx/rain.wav", Pack: "assets/other", Path: "rain.wav", Size: 19, CRC32: 1,
		}}}
		_, err := e.export(ExportRequest{IDs: []string{e.rain.ID, e.thunder.ID}, Folders: map[string]string{e.rain.ID: "sfx"}})
		if err == nil || !strings.Contains(err.Error(), "assets/other!/rain.wav") {
			t.Errorf("Export = %v, want it refused naming the owner assets/other!/rain.wav", err)
		}
		if got := e.writtenFiles(); !slices.Equal(got, []string{"sfx/rain.wav"}) || string(e.game.files["sfx/rain.wav"]) != "someone else's rain" {
			t.Errorf("the game holds %q, want only the owner's sfx/rain.wav, untouched", got)
		}
		if got := e.manifestFiles(); !slices.Equal(got, []string{"sfx/rain.wav"}) {
			t.Errorf("the manifest records %q, want it as it was", got)
		}
	})

	t.Run("a_dry_run_with_folders_returns_the_plan_and_writes_nothing", func(t *testing.T) {
		e := newFolderExport(t)
		steps, err := e.export(ExportRequest{
			IDs:     []string{e.rain.ID, e.thunder.ID},
			Folders: map[string]string{e.rain.ID: "sfx"},
			DryRun:  true,
		})
		if err != nil {
			t.Fatalf("Export: %v", err)
		}
		var got []string
		for _, s := range steps {
			got = append(got, stepLine(s))
		}
		want := []string{
			"new | sfx/rain.wav | " + e.rain.Locator + " | ",
			"new | audio/thunder.wav | " + e.thunder.Locator + " | ",
		}
		if !slices.Equal(got, want) {
			t.Errorf("planned\n%q\nwant\n%q", got, want)
		}
		if len(e.game.files) > 0 || e.game.manifest != nil {
			t.Errorf("wrote %q and a manifest %v, want nothing written", e.writtenFiles(), e.game.manifest)
		}
	})
}

// TestGames is the game picker's list, from the games export writes into.
func TestGames(t *testing.T) {
	t.Run("the_games_are_the_games_folder's", func(t *testing.T) {
		e := newFolderExport(t)
		got, err := e.x.Games()
		if err != nil || !slices.Equal(got, []string{"demo"}) {
			t.Errorf("Games = %q, %v, want [demo]", got, err)
		}
	})

	t.Run("with_no_games_folder_it_is_ErrNoGames", func(t *testing.T) {
		x := NewIndex(mapOpener{fstest.MapFS{}}, exportIndex{})
		if _, err := x.Games(); !errors.Is(err, ErrNoGames) {
			t.Errorf("Games: %v, want ErrNoGames", err)
		}
	})
}
