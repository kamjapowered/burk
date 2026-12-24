package probe_test

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"testing"
	"time"

	"burk/adapter/probe"
)

type obj = map[string]any

// glb is a binary gltf of doc: its header, the JSON chunk padded with spaces,
// then a BIN chunk of bin zero bytes, none when bin is 0.
func glb(t *testing.T, doc obj, bin int) []byte {
	t.Helper()
	js, err := json.Marshal(doc)
	if err != nil {
		t.Fatal(err)
	}
	for len(js)%4 != 0 {
		js = append(js, ' ')
	}
	chunk := func(kind string, body []byte) []byte {
		out := binary.LittleEndian.AppendUint32(nil, uint32(len(body)))
		return append(append(out, kind...), body...)
	}
	body := chunk("JSON", js)
	if bin > 0 {
		body = append(body, chunk("BIN\x00", make([]byte, bin))...)
	}
	out := binary.LittleEndian.AppendUint32([]byte("glTF"), 2)
	out = binary.LittleEndian.AppendUint32(out, uint32(12+len(body)))
	return append(out, body...)
}

// riggedDoc is two meshes, a skin of three joints whose names start with
// prefix, and three animations named Walk, Idle and Walk again, the longest
// 2.5 s. each animation reads its times from the accessor of its index.
func riggedDoc(prefix string) obj {
	anim := func(name string, input int) obj {
		return obj{
			"name":     name,
			"samplers": []obj{{"input": input, "output": 3}},
			"channels": []obj{{"sampler": 0, "target": obj{"node": 1, "path": "rotation"}}},
		}
	}
	times := func(end float64) obj {
		return obj{"componentType": 5126, "count": 2, "type": "SCALAR", "min": []float64{0}, "max": []float64{end}}
	}
	return obj{
		"asset":  obj{"version": "2.0"},
		"meshes": []obj{{"name": "body"}, {"name": "sword"}},
		"nodes": []obj{
			{"name": "Armature", "children": []int{1}},
			{"name": prefix + "Hips", "children": []int{2}},
			{"name": prefix + "Spine", "children": []int{3}},
			{"name": prefix + "Head"},
			{"name": "BodyMesh", "mesh": 0, "skin": 0},
			{"name": "SwordMesh", "mesh": 1},
		},
		"skins":      []obj{{"joints": []int{1, 2, 3}}},
		"animations": []obj{anim("Walk", 0), anim("Idle", 1), anim("Walk", 2)},
		"accessors":  []obj{times(1.25), times(2.5), times(0.5), {"componentType": 5126, "count": 2, "type": "VEC4"}},
	}
}

func riggedWant(prefix string) map[string]string {
	return map[string]string{"clips": "Walk, Idle", "rig": prefix, "meshes": "2", "bones": "3"}
}

// jsonOnly fails a read past the JSON chunk and the BIN chunk's header.
type jsonOnly struct {
	r    io.Reader
	left int
}

var errReadBIN = errors.New("the BIN chunk was read")

func (j *jsonOnly) Read(p []byte) (int, error) {
	if j.left <= 0 {
		return 0, errReadBIN
	}
	n, err := j.r.Read(p[:min(len(p), j.left)])
	j.left -= n
	return n, err
}

func TestGLBMetadata(t *testing.T) {
	for _, prefix := range []string{"mixamorig_", "CC_Base_", "Bip01_", "ValveBiped_", "DEF-"} {
		t.Run("a_rigged_animated_glb_gives_its_clips_counts_longest_clip_and_the_rig_"+prefix, func(t *testing.T) {
			wantProbe(t, "prop_12.glb", glb(t, riggedDoc(prefix), 64), 2500*time.Millisecond, riggedWant(prefix), false)
		})
	}
	t.Run("a_glb_is_read_no_further_than_its_json_chunk", func(t *testing.T) {
		const bin = 1 << 20
		data := glb(t, riggedDoc("mixamorig_"), bin)
		r := &jsonOnly{r: bytes.NewReader(data), left: len(data) - bin}
		got, err := probe.Prober{}.Probe("prop_12.glb", r, int64(len(data)))
		if err != nil {
			t.Fatalf("Probe: %v", err)
		}
		if want := riggedWant("mixamorig_"); !maps.Equal(got.Metadata, want) {
			t.Errorf("metadata = %q, want %q", got.Metadata, want)
		}
	})
	t.Run("a_static_glb_gives_only_its_mesh_count_and_no_duration", func(t *testing.T) {
		doc := obj{"asset": obj{"version": "2.0"}, "meshes": []obj{{"name": "crate"}}, "nodes": []obj{{"mesh": 0}}}
		wantProbe(t, "prop_12.glb", glb(t, doc, 16), 0, map[string]string{"meshes": "1"}, false)
	})
	t.Run("bones_without_a_known_prefix_give_no_rig", func(t *testing.T) {
		want := riggedWant("")
		delete(want, "rig")
		wantProbe(t, "prop_12.glb", glb(t, riggedDoc(""), 0), 2500*time.Millisecond, want, false)
	})
	t.Run("a_corrupt_glb_header_is_an_error_where_a_sound_one_is_not", func(t *testing.T) {
		good := glb(t, riggedDoc("mixamorig_"), 0)
		wantProbe(t, "a.glb", good, 2500*time.Millisecond, riggedWant("mixamorig_"), false)
		badMagic := append([]byte("nope"), good[4:]...)
		for name, data := range map[string][]byte{"bad magic": badMagic, "cut header": good[:10], "cut json": good[:40], "empty": nil} {
			if _, err := (probe.Prober{}).Probe("a.glb", bytes.NewReader(data), int64(len(data))); err == nil {
				t.Errorf("%s: Probe succeeded, want an error", name)
			}
		}
	})
	t.Run("a_glb_with_indexes_out_of_range_keeps_its_valid_fields", func(t *testing.T) {
		doc := riggedDoc("mixamorig_")
		doc["skins"] = []obj{{"joints": []int{1, 99, -1}}, {}}
		doc["animations"].([]obj)[1]["samplers"] = []obj{{"input": 99}}
		data := glb(t, doc, 0)
		got, err := probe.Prober{}.Probe("a.glb", bytes.NewReader(data), int64(len(data)))
		if err != nil {
			t.Fatalf("Probe: %v", err)
		}
		if got.Metadata["clips"] != "Walk, Idle" || got.Metadata["meshes"] != "2" || got.Duration != 1250*time.Millisecond {
			t.Errorf("got %q and %v, want clips Walk, Idle, 2 meshes and 1.25s", got.Metadata, got.Duration)
		}
	})
	t.Run("a_glb_missing_optional_fields_keeps_the_others", func(t *testing.T) {
		doc := obj{
			"asset":  obj{"version": "2.0"},
			"meshes": []obj{{}},
			"animations": []obj{
				{"samplers": []obj{{"input": 0}}},
				{"name": "Walk"},
			},
			"accessors": []obj{{}},
		}
		wantProbe(t, "a.glb", glb(t, doc, 0), 0, map[string]string{"clips": "Walk", "meshes": "1"}, false)
	})
}
