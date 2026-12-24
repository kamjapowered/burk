package cmd

import (
	"encoding/binary"
	"encoding/json"
	"maps"
	"path/filepath"
	"strings"
	"testing"

	"burk/testkit"
)

// walkGLB is a glb of one mesh, one mixamorig_ bone and a 1.5 s clip, Swagger.
func walkGLB() []byte {
	js := []byte(`{"asset":{"version":"2.0"},"meshes":[{}],"nodes":[{"name":"mixamorig_Hips"}],` +
		`"skins":[{"joints":[0]}],"accessors":[{"min":[0],"max":[1.5]}],` +
		`"animations":[{"name":"Swagger","samplers":[{"input":0}]}]}`)
	for len(js)%4 != 0 {
		js = append(js, ' ')
	}
	out := binary.LittleEndian.AppendUint32([]byte("glTF"), 2)
	out = binary.LittleEndian.AppendUint32(out, uint32(20+len(js)))
	out = binary.LittleEndian.AppendUint32(out, uint32(len(js)))
	return append(append(out, "JSON"...), js...)
}

// rollFBX is an ascii fbx of one mesh, one CC_Base_ bone and a 2 s clip,
// Tumble.
const rollFBX = `; FBX 7.4.0 project file
Objects:  {
	Geometry: 1, "Geometry::", "Mesh" {
	}
	Model: 2, "Model::CC_Base_Hip", "LimbNode" {
	}
	AnimationStack: 3, "AnimStack::Tumble", "" {
		Properties70:  {
			P: "LocalStop", "KTime", "Time", "",92372316000
		}
	}
}
`

// indexModels indexes a zip holding a glb, an fbx and an obj, and returns the
// home, the root and what burk index said on stderr.
func indexModels(t *testing.T) (home, root, stderr string) {
	t.Helper()
	home = isolate(t)
	root = filepath.Join(home, "assets")
	testkit.WriteZip(t, filepath.Join(root, "kit.zip"),
		testkit.File{Path: "prop_12.glb", Data: walkGLB()},
		testkit.File{Path: "anim_01.fbx", Data: []byte(rollFBX)},
		testkit.File{Path: "crate.obj", Data: []byte("v 0 0 0\n")},
	)
	out, stderr, err := runBoth(t, "index", "--root", root)
	if err != nil {
		t.Fatalf("burk index: %v\n%s", err, out)
	}
	return home, root, stderr
}

func TestModelMetadata(t *testing.T) {
	cases := []struct {
		path, clip, rig, text string
		ms                    float64
		md                    map[string]string
	}{
		{"prop_12.glb", "Swagger", "mixamorig", "1.5s", 1500,
			map[string]string{"clips": "Swagger", "rig": "mixamorig_", "meshes": "1", "bones": "1"}},
		{"anim_01.fbx", "Tumble", "CC_Base", "2s", 2000,
			map[string]string{"clips": "Tumble", "rig": "CC_Base_", "meshes": "1", "bones": "1"}},
	}
	t.Run("indexing_probes_glb_and_fbx_and_does_not_count_an_obj_as_unreadable", func(t *testing.T) {
		home, _, stderr := indexModels(t)
		if stderr != "" {
			t.Errorf("burk index said %q on stderr, want nothing", stderr)
		}
		for _, c := range cases {
			got := assetAt(t, home, "assets/kit.zip", c.path)
			if !maps.Equal(got.Metadata, c.md) || float64(got.Duration.Milliseconds()) != c.ms {
				t.Errorf("%s has %q and %v, want %q and %s", c.path, got.Metadata, got.Duration, c.md, c.text)
			}
		}
	})
	t.Run("search_finds_a_glb_and_an_fbx_by_clip_name_and_rig_prefix", func(t *testing.T) {
		_, root, _ := indexModels(t)
		for _, c := range cases {
			for _, word := range []string{c.clip, c.rig} {
				out := burkOK(t, "search", word, "--root", root)
				if got := lines(out); len(got) != 1 || !strings.HasSuffix(got[0], c.path) {
					t.Errorf("burk search %s printed %q, want only %s", word, got, c.path)
				}
			}
		}
	})
	t.Run("info_shows_the_3d_metadata_and_duration_as_text_and_json_and_omits_them_when_empty", func(t *testing.T) {
		home, root, _ := indexModels(t)
		info := func(path string) (string, map[string]any) {
			id := assetAt(t, home, "assets/kit.zip", path).ID
			var doc struct {
				Asset map[string]any `json:"asset"`
			}
			out := burkOK(t, "info", id, "--json", "--root", root)
			if err := json.Unmarshal([]byte(out), &doc); err != nil {
				t.Fatalf("burk info --json printed %q: %v", out, err)
			}
			return burkOK(t, "info", id, "--root", root), doc.Asset
		}
		for _, c := range cases {
			text, doc := info(c.path)
			want := []string{"duration  " + c.text}
			for k, v := range c.md {
				want = append(want, "meta."+k+"  "+v)
			}
			for _, line := range want {
				if !strings.Contains(text, line+"\n") {
					t.Errorf("burk info of %s printed\n%s\nwant the line %q", c.path, text, line)
				}
			}
			got := map[string]string{}
			md, _ := doc["metadata"].(map[string]any)
			for k, v := range md {
				got[k], _ = v.(string)
			}
			if !maps.Equal(got, c.md) || doc["duration_ms"] != c.ms {
				t.Errorf("burk info --json of %s holds %q and %v, want %q and %v", c.path, got, doc["duration_ms"], c.md, c.ms)
			}
		}
		text, doc := info("crate.obj")
		if strings.Contains(text, "meta.") || strings.Contains(text, "duration") || doc["metadata"] != nil || doc["duration_ms"] != nil {
			t.Errorf("burk info of crate.obj printed\n%s%v\nwant no metadata and no duration", text, doc)
		}
	})
}
