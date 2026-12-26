package cmd

import (
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/adapter/conf"
	"burk/testkit"
)

func TestUnifiedTags(t *testing.T) {
	writeUnifiedRoot := func(t *testing.T, home string) (root, packKey, btnID, panelID, hitID string) {
		t.Helper()
		root = filepath.Join(home, "assets")
		packKey = "assets/pack.zip"
		testkit.WriteZip(t, filepath.Join(root, "pack.zip"),
			testkit.File{Path: "UI/button.png", Data: testkit.PNG(t, 8, 8)},
			testkit.File{Path: "UI/panel.png", Data: testkit.PNG(t, 8, 8)},
			testkit.File{Path: "Audio/hit.ogg", Data: testkit.OggVorbis(44100, 1, 22050)},
		)
		btnID = idOf(packKey, "UI/button.png")
		panelID = idOf(packKey, "UI/panel.png")
		hitID = idOf(packKey, "Audio/hit.ogg")
		return
	}

	t.Run("search_with_repeatable_tag_uses_and_semantics_across_derived_and_owner_tags", func(t *testing.T) {
		home := isolate(t)
		root, _, btnID, _, hitID := writeUnifiedRoot(t, home)
		tag(t, root, btnID, "medieval")
		tag(t, root, hitID, "medieval")

		if got := searchIDs(t, root, "--tag", "ui", "--tag", "medieval"); !slices.Equal(got, []string{btnID}) {
			t.Errorf("burk search --tag ui --tag medieval = %q, want [%s]", got, btnID)
		}
		if got := searchIDs(t, root, "--tag", "audio", "--tag", "sfx", "--tag", "medieval"); !slices.Equal(got, []string{hitID}) {
			t.Errorf("burk search --tag audio --tag sfx --tag medieval = %q, want [%s]", got, hitID)
		}
	})

	t.Run("search_type_audio_matches_an_image_manually_tagged_audio_and_increments_counts_audio", func(t *testing.T) {
		home := isolate(t)
		root, _, btnID, _, hitID := writeUnifiedRoot(t, home)
		tag(t, root, btnID, "audio")

		out, err := run(t, "search", "--type", "audio", "--json", "--root", root)
		if err != nil {
			t.Fatalf("burk search --type audio --json: %v", err)
		}
		var doc struct {
			Total  int            `json:"total"`
			Counts map[string]int `json:"counts"`
			Hits   []struct {
				ID string `json:"id"`
			} `json:"hits"`
		}
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("unmarshal search json: %v\n%s", err, out)
		}
		var got []string
		for _, h := range doc.Hits {
			got = append(got, h.ID)
		}
		slices.Sort(got)
		want := sorted(btnID, hitID)
		if !slices.Equal(got, want) {
			t.Errorf("burk search --type audio hits = %q, want %q", got, want)
		}
		if doc.Total != 2 {
			t.Errorf("burk search --type audio total = %d, want 2", doc.Total)
		}
		if doc.Counts["audio"] != 2 {
			t.Errorf("burk search --type audio counts.audio = %d, want 2", doc.Counts["audio"])
		}
		if doc.Counts["image"] != 2 {
			t.Errorf("burk search --type audio counts.image = %d, want 2", doc.Counts["image"])
		}
		if gotTag := searchIDs(t, root, "--tag", "audio"); !slices.Equal(gotTag, want) {
			t.Errorf("burk search --tag audio = %q, want %q", gotTag, want)
		}
	})

	t.Run("search_json_includes_tag_counts_for_non_kind_tags", func(t *testing.T) {
		home := isolate(t)
		root, _, btnID, _, _ := writeUnifiedRoot(t, home)
		tag(t, root, btnID, "medieval")

		out, err := run(t, "search", "--json", "--root", root)
		if err != nil {
			t.Fatalf("burk search --json: %v", err)
		}
		var doc struct {
			TagCounts map[string]int `json:"tag_counts"`
		}
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("unmarshal search json: %v\n%s", err, out)
		}
		if doc.TagCounts["ui"] != 2 || doc.TagCounts["sfx"] != 1 || doc.TagCounts["medieval"] != 1 {
			t.Errorf("burk search --json tag_counts = %v, want ui=2 sfx=1 medieval=1", doc.TagCounts)
		}
		for _, k := range []string{"image", "audio", "video", "model", "animation", "font", "other"} {
			if n, ok := doc.TagCounts[k]; ok {
				t.Errorf("burk search --json tag_counts included kind tag %q = %d", k, n)
			}
		}
	})

	t.Run("info_includes_derived_tags_while_keeping_tags_as_owner_tags_and_tags_json_holds_only_owner_tags", func(t *testing.T) {
		home := isolate(t)
		root, packKey, btnID, _, _ := writeUnifiedRoot(t, home)
		tag(t, root, btnID, "medieval")

		plain := info(t, root, btnID)
		if !strings.Contains(plain, "\nderived_tags  image ui\n") {
			t.Errorf("burk info %s plain text printed\n%s\nwant derived_tags  image ui", btnID, plain)
		}
		if !strings.Contains(plain, "\ntags  medieval\n") {
			t.Errorf("burk info %s plain text printed\n%s\nwant tags  medieval", btnID, plain)
		}

		rawJSON := info(t, root, btnID, "--json")
		var doc struct {
			Asset struct {
				Tags        []string `json:"tags"`
				DerivedTags []string `json:"derived_tags"`
			} `json:"asset"`
		}
		if err := json.Unmarshal([]byte(rawJSON), &doc); err != nil {
			t.Fatalf("unmarshal info json: %v\n%s", err, rawJSON)
		}
		if !slices.Equal(doc.Asset.DerivedTags, []string{"image", "ui"}) {
			t.Errorf("burk info --json derived_tags = %q, want [image ui]", doc.Asset.DerivedTags)
		}
		if !slices.Equal(doc.Asset.Tags, []string{"medieval"}) {
			t.Errorf("burk info --json tags = %q, want [medieval]", doc.Asset.Tags)
		}

		tagsFile, err := conf.ReadTags(filepath.Join(home, ".config", "burk", "tags.json"))
		if err != nil {
			t.Fatalf("read tags.json: %v", err)
		}
		loc := packKey + "!/UI/button.png"
		if len(tagsFile) != 1 || !slices.Equal(tagsFile[loc], []string{"medieval"}) {
			t.Errorf("tags.json = %v, want only owner tag medieval on %s", tagsFile, loc)
		}
	})
}
