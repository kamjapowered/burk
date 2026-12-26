package cmd

import (
	"encoding/json"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/testkit"
)

func TestSearchAssetTabs(t *testing.T) {
	root := filepath.Join(isolate(t), "assets")
	testkit.WriteZip(t, filepath.Join(root, "categories.zip"), testkit.Categories(t)...)
	counts := map[string]int{"image": 1, "audio": 1, "video": 3, "model": 1, "animation": 1, "font": 1, "other": 5}
	cases := []struct {
		filter []string
		paths  []string
	}{
		{nil, nil},
		{[]string{"--type", "model"}, []string{"still.obj"}},
		{[]string{"--type", "animation"}, []string{"motion.glb"}},
		{[]string{"--type", "video"}, []string{"preview.webm", "sample.MP4", "sample.mov"}},
		{[]string{"--type", "other"}, []string{"extra.7z", "extra.rar", "notes.txt", "scene.BLEND", "scene.unitypackage"}},
		{[]string{"--type", "archive"}, []string{"extra.7z", "extra.rar", "scene.unitypackage"}},
		{[]string{"--tag", "archive"}, []string{"extra.7z", "extra.rar", "scene.unitypackage"}},
		{[]string{"--type", "other", "--tag", "project"}, []string{"scene.BLEND", "scene.unitypackage"}},
	}
	for _, terms := range [][]string{nil, {"categories"}} {
		for _, c := range cases {
			args := append([]string{"search", "--json", "--root", root}, terms...)
			args = append(args, c.filter...)
			t.Run(strings.Join(append(append([]string{"search"}, terms...), c.filter...), " "), func(t *testing.T) {
				out, err := run(t, args...)
				if err != nil {
					t.Fatalf("burk search %v: %v", args, err)
				}
				var doc struct {
					Total     int            `json:"total"`
					Counts    map[string]int `json:"counts"`
					TagCounts map[string]int `json:"tag_counts"`
					Hits      []struct {
						Path string `json:"path"`
						Kind string `json:"kind"`
					} `json:"hits"`
				}
				if err := json.Unmarshal([]byte(out), &doc); err != nil {
					t.Fatal(err)
				}
				if len(c.filter) == 0 || len(c.filter) == 2 && c.filter[0] == "--type" && c.filter[1] != "archive" {
					if !maps.Equal(doc.Counts, counts) {
						t.Errorf("counts = %v, want %v", doc.Counts, counts)
					}
				}
				if _, ok := doc.Counts["archive"]; ok {
					t.Errorf("archive is in tab counts: %v", doc.Counts)
				}
				if c.paths == nil {
					if doc.Total != 13 || doc.TagCounts["archive"] != 3 || doc.TagCounts["project"] != 2 {
						t.Errorf("all: total %d, tag_counts %v, want 13, archive=3, project=2", doc.Total, doc.TagCounts)
					}
					return
				}
				var paths []string
				for _, hit := range doc.Hits {
					paths = append(paths, hit.Path)
					if hit.Path == "motion.glb" && hit.Kind != "model" {
						t.Errorf("animated GLB kind = %q, want model", hit.Kind)
					}
				}
				slices.Sort(paths)
				if doc.Total != len(c.paths) || !slices.Equal(paths, c.paths) {
					t.Errorf("total %d, hits %v, want %v", doc.Total, paths, c.paths)
				}
				if slices.Contains(c.filter, "archive") && doc.TagCounts["archive"] != 3 {
					t.Errorf("archive filter tag_counts = %v, want archive=3", doc.TagCounts)
				}
				if slices.Contains(c.filter, "project") && doc.TagCounts["project"] != 2 {
					t.Errorf("project filter tag_counts = %v, want project=2", doc.TagCounts)
				}
			})
		}
	}
}

func TestArchiveTypeAliasMatchesOwnerTags(t *testing.T) {
	root := filepath.Join(isolate(t), "assets")
	testkit.WriteZip(t, filepath.Join(root, "categories.zip"), testkit.Categories(t)...)
	picture := idOf("assets/categories.zip", "picture.png")
	burkOK(t, "tag", picture, "archive", "--root", root)
	want := []string{
		picture,
		idOf("assets/categories.zip", "extra.rar"),
		idOf("assets/categories.zip", "extra.7z"),
		idOf("assets/categories.zip", "scene.unitypackage"),
	}
	slices.Sort(want)
	for _, flag := range []string{"--type", "--tag"} {
		doc := searchEveryJSON(t, "search", "--json", "--root", root, flag, "archive")
		got := doc.ids()
		slices.Sort(got)
		if doc.Total != len(want) || !slices.Equal(got, want) {
			t.Errorf("%s archive: total %d, IDs %v, want %v", flag, doc.Total, got, want)
		}
	}
}

func TestExportVideo(t *testing.T) {
	home := isolate(t)
	root := filepath.Join(home, "assets")
	files := testkit.Categories(t)
	testkit.WriteZip(t, filepath.Join(root, "categories.zip"), files...)
	writeConfig(t, home, `{"roots":["~/assets"],"games":"~/games"}`)
	mkdir(t, filepath.Join(home, "games", "demo"))
	burkOK(t, "licence", "assets/categories.zip", "--none", "--label", "CC0")
	export(t, "demo", idOf("assets/categories.zip", "preview.webm"))
	var want []byte
	for _, f := range files {
		if f.Path == "preview.webm" {
			want = f.Data
		}
	}
	if got := readFile(t, filepath.Join(gameAssets(home), "videos", "preview.webm")); got != string(want) {
		t.Errorf("exported video holds %d bytes, want the fixture's %d bytes", len(got), len(want))
	}
}
