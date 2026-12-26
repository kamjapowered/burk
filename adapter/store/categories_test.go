package store_test

import (
	"maps"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"burk/adapter/store"
	"burk/domain/model"
)

func TestAssetTabCounts(t *testing.T) {
	if store.Version != 15 {
		t.Errorf("store.Version = %d, want 15", store.Version)
	}
	s := open(t, filepath.Join(t.TempDir(), "index.db"))
	still := asset(kenney, "fixture/still.obj", model.KindModel, 1, 1)
	animated := asset(kenney, "fixture/clip.glb", model.KindModel, 1, 2)
	animated.Duration = time.Second
	video := asset(kenney, "fixture/preview.webm", model.KindVideo, 1, 3)
	archive := asset(kenney, "fixture/kit.unitypackage", model.KindArchive, 1, 4)
	project := asset(kenney, "fixture/scene.blend", model.KindOther, 1, 5)
	if err := s.ReplacePack(kenney, []model.Asset{still, animated, video, archive, project}); err != nil {
		t.Fatal(err)
	}
	wantCounts := map[model.Kind]int{"model": 1, "animation": 1, "video": 1, "other": 2}
	for _, terms := range [][]model.Term{nil, {{Word: "fixture"}}} {
		for _, c := range []struct {
			tab   model.Kind
			paths []string
			tags  map[string]int
		}{
			{"", []string{animated.Path, archive.Path, video.Path, project.Path, still.Path}, map[string]int{"archive": 1, "project": 2}},
			{"model", []string{still.Path}, nil},
			{"animation", []string{animated.Path}, nil},
			{"video", []string{video.Path}, nil},
			{"other", []string{archive.Path, project.Path}, map[string]int{"archive": 1, "project": 2}},
		} {
			page, err := s.Search(model.Query{Terms: terms, Kind: c.tab, Limit: 20})
			if err != nil {
				t.Fatal(err)
			}
			for k, want := range wantCounts {
				if page.Counts[k] != want {
					t.Errorf("terms %v tab %q counts[%s] = %d, want %d", terms, c.tab, k, page.Counts[k], want)
				}
			}
			for k, n := range page.Counts {
				if k == "archive" || n != 0 && wantCounts[k] != n {
					t.Errorf("terms %v tab %q unexpected tab count %s=%d", terms, c.tab, k, n)
				}
			}
			var paths []string
			for _, h := range page.Hits {
				paths = append(paths, h.Path)
			}
			slices.Sort(paths)
			slices.Sort(c.paths)
			if page.Total != len(c.paths) || !slices.Equal(paths, c.paths) {
				t.Errorf("terms %v tab %q total %d paths %v, want %v", terms, c.tab, page.Total, paths, c.paths)
			}
			if !maps.Equal(page.TagCounts, c.tags) {
				t.Errorf("terms %v tab %q tag_counts %v, want %v", terms, c.tab, page.TagCounts, c.tags)
			}
		}
		for _, tag := range []string{"archive", "project"} {
			page, err := s.Search(model.Query{Terms: terms, Tags: []string{tag}, Kind: model.KindOther, Limit: 20})
			if err != nil {
				t.Fatal(err)
			}
			want := map[string]int{"archive": 1, "project": 2}[tag]
			if page.Total != want || len(page.Hits) != want || page.Counts[model.KindOther] != want {
				t.Errorf("other + %s: total %d, hits %d, counts %v, want %d", tag, page.Total, len(page.Hits), page.Counts, want)
			}
		}
	}
}
