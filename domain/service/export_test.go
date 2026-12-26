package service

import (
	"fmt"
	"reflect"
	"slices"
	"testing"

	"burk/domain/model"
)

// planAsset is the asset at path in pack, its crc32 and size those of data.
func planAsset(pack, path string, crc uint32, size int64) model.Asset {
	a := model.NewAsset(pack, path, size)
	a.CRC32, a.HasCRC32 = crc, true
	return a
}

// manifestFile is a's manifest entry at file.
func manifestFile(file string, a model.Asset) model.ManifestFile {
	return model.ManifestFile{File: file, Pack: a.Pack, Path: a.Path, CRC32: a.CRC32, Size: a.Size}
}

// sumOf is a's size and crc32, as a file holding it has them.
func sumOf(a model.Asset) model.FileSum {
	return model.FileSum{Size: a.Size, CRC32: a.CRC32}
}

// stepLine is a step as one comparable line: outcome, file, locator, owner.
func stepLine(s Step) string {
	return fmt.Sprintf("%s | %s | %s | %s", s.Outcome, s.File, s.Asset.Locator, s.Owner)
}

func TestPlan(t *testing.T) {
	door := planAsset("assets/kenney.zip", "Sprites/Forest/door.png", 0x11111111, 120)
	otherDoor := planAsset("assets/other.zip", "door.png", 0x22222222, 80)
	click := planAsset("assets/kenney.zip!/Extra/bonus.zip", "click.ogg", 0x33333333, 9)
	rain := planAsset("assets/sounds", "rain.wav", 0x44444444, 44)
	font := planAsset("assets/kenney.zip", "Fonts/blocky.ttf", 0x55555555, 15)
	pine := planAsset("assets/kenney.zip", "Models/pine.glb", 0x66666666, 9)
	changed := model.FileSum{Size: door.Size, CRC32: 0x99999999}

	cases := []struct {
		name      string
		selection []model.Asset
		to        string
		manifest  []model.ManifestFile
		disk      map[string]model.FileSum
		want      []string
	}{
		{"an_asset_not_in_the_manifest_with_nothing_on_disk_is_new_at_its_base_name",
			[]model.Asset{door}, "", nil, nil,
			[]string{"new | images/door.png | assets/kenney.zip!/Sprites/Forest/door.png | "}},
		{"each_kind_goes_to_its_default_folder",
			[]model.Asset{door, click, font, pine}, "", nil, nil,
			[]string{
				"new | images/door.png | " + door.Locator + " | ",
				"new | audio/click.ogg | " + click.Locator + " | ",
				"new | fonts/blocky.ttf | " + font.Locator + " | ",
				"new | models/pine.glb | " + pine.Locator + " | ",
			}},
		{"to_puts_every_asset_in_that_folder",
			[]model.Asset{door, click}, "ui/sfx", nil, nil,
			[]string{
				"new | ui/sfx/door.png | " + door.Locator + " | ",
				"new | ui/sfx/click.ogg | " + click.Locator + " | ",
			}},
		{"an_asset_in_the_manifest_whose_file_matches_is_already_there",
			[]model.Asset{door}, "", []model.ManifestFile{manifestFile("images/door.png", door)},
			map[string]model.FileSum{"images/door.png": sumOf(door)},
			[]string{"already there | images/door.png | " + door.Locator + " | "}},
		{"an_asset_in_the_manifest_whose_file_is_missing_is_new_again",
			[]model.Asset{door}, "", []model.ManifestFile{manifestFile("images/door.png", door)}, nil,
			[]string{"new | images/door.png | " + door.Locator + " | "}},
		{"an_asset_in_the_manifest_whose_file_changed_is_new_again",
			[]model.Asset{door}, "", []model.ManifestFile{manifestFile("images/door.png", door)},
			map[string]model.FileSum{"images/door.png": changed},
			[]string{"new | images/door.png | " + door.Locator + " | "}},
		{"an_asset_already_exported_elsewhere_stays_at_its_manifest_file",
			[]model.Asset{door}, "", []model.ManifestFile{manifestFile("props/door.png", door)},
			map[string]model.FileSum{"props/door.png": sumOf(door)},
			[]string{"already there | props/door.png | " + door.Locator + " | "}},
		{"an_asset_already_exported_elsewhere_is_not_copied_again_by_to",
			[]model.Asset{door}, "ui", []model.ManifestFile{manifestFile("props/door.png", door)},
			map[string]model.FileSum{"props/door.png": sumOf(door)},
			[]string{"already there | props/door.png | " + door.Locator + " | "}},
		{"a_different_file_burk_did_not_export_is_a_conflict_with_no_owner",
			[]model.Asset{door}, "", nil,
			map[string]model.FileSum{"images/door.png": changed},
			[]string{"conflict | images/door.png | " + door.Locator + " | "}},
		{"an_identical_file_burk_did_not_export_is_already_there",
			[]model.Asset{door}, "", nil,
			map[string]model.FileSum{"images/door.png": sumOf(door)},
			[]string{"already there | images/door.png | " + door.Locator + " | "}},
		{"a_file_the_manifest_gives_another_asset_is_a_conflict_naming_it",
			[]model.Asset{otherDoor}, "", []model.ManifestFile{manifestFile("images/door.png", door)},
			map[string]model.FileSum{"images/door.png": sumOf(door)},
			[]string{"conflict | images/door.png | " + otherDoor.Locator + " | " + door.Locator}},
		{"a_file_the_manifest_gives_another_asset_is_a_conflict_even_when_missing",
			[]model.Asset{otherDoor}, "", []model.ManifestFile{manifestFile("images/door.png", door)}, nil,
			[]string{"conflict | images/door.png | " + otherDoor.Locator + " | " + door.Locator}},
		{"to_resolves_a_conflict",
			[]model.Asset{otherDoor}, "alt", []model.ManifestFile{manifestFile("images/door.png", door)},
			map[string]model.FileSum{"images/door.png": sumOf(door)},
			[]string{"new | alt/door.png | " + otherDoor.Locator + " | "}},
		{"two_selected_assets_with_one_target_conflict_naming_the_first",
			[]model.Asset{door, otherDoor}, "", nil, nil,
			[]string{
				"new | images/door.png | " + door.Locator + " | ",
				"conflict | images/door.png | " + otherDoor.Locator + " | " + door.Locator,
			}},
		{"an_asset_selected_twice_is_planned_once",
			[]model.Asset{door, click, door}, "", nil, nil,
			[]string{
				"new | images/door.png | " + door.Locator + " | ",
				"new | audio/click.ogg | " + click.Locator + " | ",
			}},
		{"the_manifest_as_the_selection_restores_what_is_missing_or_changed",
			[]model.Asset{door, click, rain}, "",
			[]model.ManifestFile{
				manifestFile("images/door.png", door),
				manifestFile("sfx/click.ogg", click),
				manifestFile("audio/rain.wav", rain),
			},
			map[string]model.FileSum{"images/door.png": changed, "audio/rain.wav": sumOf(rain)},
			[]string{
				"new | images/door.png | " + door.Locator + " | ",
				"new | sfx/click.ogg | " + click.Locator + " | ",
				"already there | audio/rain.wav | " + rain.Locator + " | ",
			}},
		{"an_empty_selection_plans_nothing",
			nil, "", []model.ManifestFile{manifestFile("images/door.png", door)}, nil, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			steps := Plan(c.selection, c.to, model.Manifest{Files: c.manifest}, c.disk)
			var got []string
			for _, s := range steps {
				got = append(got, stepLine(s))
			}
			if !slices.Equal(got, c.want) {
				t.Errorf("Plan planned\n%q\nwant\n%q", got, c.want)
			}
		})
	}
}

// TestPlanKeepsTheAsset checks a step carries the asset it plans, whole, so
// the export can copy it and record its crc32 and size.
func TestPlanKeepsTheAsset(t *testing.T) {
	t.Run("a_step_carries_its_asset", func(t *testing.T) {
		door := planAsset("assets/kenney.zip", "Sprites/door.png", 0x11111111, 120)
		steps := Plan([]model.Asset{door}, "", model.Manifest{}, nil)
		if len(steps) != 1 || !reflect.DeepEqual(steps[0].Asset, door) {
			t.Fatalf("Plan returned %+v, want one step carrying %+v", steps, door)
		}
	})
}

func TestVideoExportFolder(t *testing.T) {
	if got := KindFolder(model.KindVideo); got != "videos" {
		t.Errorf("KindFolder(video) = %q, want videos", got)
	}
	for _, path := range []string{"preview.mp4", "preview.webm", "preview.mov"} {
		a := planAsset("assets/pack.zip", "Media/"+path, 1, 10)
		steps := Plan([]model.Asset{a}, "", model.Manifest{}, nil)
		if len(steps) != 1 || steps[0].File != "videos/"+path {
			t.Errorf("Plan(%s) = %+v, want videos/%s", path, steps, path)
		}
	}
}
