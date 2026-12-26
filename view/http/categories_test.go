package http_test

import (
	"bytes"
	"maps"
	"net/http"
	"path/filepath"
	"slices"
	"testing"

	"burk/testkit"
	httpview "burk/view/http"
)

func servedCategories(t *testing.T) served {
	t.Helper()
	root := filepath.Join(t.TempDir(), "assets")
	files := testkit.Categories(t)
	testkit.WriteZip(t, filepath.Join(root, "categories.zip"), files...)
	byLocator := map[string][]byte{}
	for _, f := range files {
		byLocator["assets/categories.zip!/"+f.Path] = f.Data
	}
	return serveRoot(t, root, byLocator, nil)
}

func TestAssetTabsRoute(t *testing.T) {
	s := servedCategories(t)
	counts := map[string]int{"image": 1, "audio": 1, "video": 3, "model": 1, "animation": 1, "font": 1, "other": 5}
	for _, prefix := range []string{"/api/search?", "/api/search?q=categories&"} {
		for _, c := range []struct {
			filter string
			paths  []string
		}{
			{"", nil},
			{"kind=model", []string{"still.obj"}},
			{"kind=animation", []string{"motion.glb"}},
			{"kind=video", []string{"preview.webm", "sample.MP4", "sample.mov"}},
			{"kind=other", []string{"extra.7z", "extra.rar", "notes.txt", "scene.BLEND", "scene.unitypackage"}},
			{"kind=archive", []string{"extra.7z", "extra.rar", "scene.unitypackage"}},
			{"tag=archive", []string{"extra.7z", "extra.rar", "scene.unitypackage"}},
			{"kind=other&tag=project", []string{"scene.BLEND", "scene.unitypackage"}},
		} {
			t.Run(prefix+c.filter, func(t *testing.T) {
				page := searchOf(t, get(t, s.h, prefix+c.filter))
				switch c.filter {
				case "", "kind=model", "kind=animation", "kind=video", "kind=other":
					if !maps.Equal(page.Counts, counts) {
						t.Errorf("counts = %v, want %v", page.Counts, counts)
					}
				}
				if _, ok := page.Counts["archive"]; ok {
					t.Errorf("archive is in tab counts: %v", page.Counts)
				}
				if c.paths == nil {
					if page.Total != 13 || page.TagCounts["archive"] != 3 || page.TagCounts["project"] != 2 {
						t.Errorf("all: total %d, tag_counts %v, want 13, archive=3, project=2", page.Total, page.TagCounts)
					}
					return
				}
				var paths []string
				for _, hit := range page.Hits {
					paths = append(paths, hit.Path)
					if hit.Path == "motion.glb" && hit.Kind != "model" {
						t.Errorf("animated GLB kind = %q, want model", hit.Kind)
					}
				}
				slices.Sort(paths)
				if page.Total != len(c.paths) || !slices.Equal(paths, c.paths) {
					t.Errorf("total %d, hits %v, want %v", page.Total, paths, c.paths)
				}
				switch c.filter {
				case "kind=archive", "tag=archive":
					if page.TagCounts["archive"] != 3 {
						t.Errorf("tag_counts = %v, want archive=3", page.TagCounts)
					}
				case "kind=other", "kind=other&tag=project":
					if page.TagCounts["project"] != 2 {
						t.Errorf("tag_counts = %v, want project=2", page.TagCounts)
					}
				}
			})
		}
	}
}

func TestVideoRawRoute(t *testing.T) {
	s := servedCategories(t)
	for _, c := range []struct{ path, mime string }{
		{"sample.MP4", "video/mp4"},
		{"preview.webm", "video/webm"},
		{"sample.mov", "video/quicktime"},
	} {
		t.Run(c.path, func(t *testing.T) {
			target := "/raw/" + idOf("assets/categories.zip", c.path)
			want := s.files["assets/categories.zip!/"+c.path]
			w := get(t, s.h, target)
			if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), want) {
				t.Errorf("GET %s: status %d, %d bytes, want 200 and %d bytes", target, w.Code, w.Body.Len(), len(want))
			}
			if got := mediaType(w); got != c.mime {
				t.Errorf("Content-Type = %q, want %q", got, c.mime)
			}
			if got := w.Header().Get("Content-Security-Policy"); got != "sandbox; default-src 'none'" {
				t.Errorf("Content-Security-Policy = %q, want raw sandbox", got)
			}
			w = get(t, s.h, target, "Range", "bytes=0-3")
			if w.Code != http.StatusPartialContent || !bytes.Equal(w.Body.Bytes(), want[:4]) {
				t.Errorf("range: status %d, body %q, want 206 and %q", w.Code, w.Body.Bytes(), want[:4])
			}
		})
	}
}

func TestArchiveKindAliasMatchesOwnerTags(t *testing.T) {
	s := servedCategories(t)
	picture := idOf("assets/categories.zip", "picture.png")
	answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: picture, Words: []string{"archive"}}))
	want := []string{"extra.7z", "extra.rar", "picture.png", "scene.unitypackage"}
	for _, query := range []string{"kind=archive", "tag=archive"} {
		page := searchOf(t, get(t, s.h, "/api/search?"+query))
		var paths []string
		for _, h := range page.Hits {
			paths = append(paths, h.Path)
		}
		slices.Sort(paths)
		if page.Total != len(want) || !slices.Equal(paths, want) {
			t.Errorf("%s: total %d, hits %v, want %v", query, page.Total, paths, want)
		}
	}
}
