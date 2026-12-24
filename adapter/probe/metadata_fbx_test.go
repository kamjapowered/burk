package probe_test

import (
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"fmt"
	"strings"
	"testing"
	"time"

	"burk/adapter/probe"
)

// ktime is the fbx ticks in a second.
const ktime = 46186158000

// node is a binary fbx record. a prop is a string (S), an int64 (L) or a
// []float64 (d, deflated).
type node struct {
	name  string
	props []any
	kids  []node
}

// appendNode appends n to out, whose length is the offset in the file.
// versions from 7500 hold offsets and lengths in 64 bits.
func appendNode(out []byte, version uint32, n node) []byte {
	width := 4
	if version >= 7500 {
		width = 8
	}
	put := func(b []byte, v int) {
		if width == 8 {
			binary.LittleEndian.PutUint64(b, uint64(v))
		} else {
			binary.LittleEndian.PutUint32(b, uint32(v))
		}
	}
	var props []byte
	for _, p := range n.props {
		switch v := p.(type) {
		case string:
			props = binary.LittleEndian.AppendUint32(append(props, 'S'), uint32(len(v)))
			props = append(props, v...)
		case int64:
			props = binary.LittleEndian.AppendUint64(append(props, 'L'), uint64(v))
		case []float64:
			var z bytes.Buffer
			w := zlib.NewWriter(&z)
			binary.Write(w, binary.LittleEndian, v)
			w.Close()
			props = append(props, 'd')
			for _, u := range []int{len(v), 1, z.Len()} {
				props = binary.LittleEndian.AppendUint32(props, uint32(u))
			}
			props = append(props, z.Bytes()...)
		}
	}
	start := len(out)
	out = append(out, make([]byte, 3*width)...)
	put(out[start+width:], len(n.props))
	put(out[start+2*width:], len(props))
	out = append(append(out, byte(len(n.name))), n.name...)
	out = append(out, props...)
	if len(n.kids) > 0 {
		for _, k := range n.kids {
			out = appendNode(out, version, k)
		}
		out = append(out, make([]byte, 3*width+1)...)
	}
	put(out[start:], len(out))
	return out
}

func binaryFBX(version uint32, top ...node) []byte {
	out := binary.LittleEndian.AppendUint32([]byte("Kaydara FBX Binary  \x00\x1a\x00"), version)
	for _, n := range top {
		out = appendNode(out, version, n)
	}
	null := 13
	if version >= 7500 {
		null = 25
	}
	return append(out, make([]byte, null)...)
}

// stack is an AnimationStack from start to stop seconds; a zero start is left
// out, as exporters do.
func stack(name string, start, stop float64) node {
	p := func(key string, secs float64) node {
		return node{name: "P", props: []any{key, "KTime", "Time", "", int64(secs * ktime)}}
	}
	props := node{name: "Properties70", kids: []node{p("LocalStop", stop)}}
	if start != 0 {
		props.kids = append(props.kids, p("LocalStart", start))
	}
	return node{name: "AnimationStack", props: []any{int64(3), name + "\x00\x01AnimStack", ""}, kids: []node{props}}
}

// objects is two meshes, a blend shape, three limb bones starting with prefix
// and a model that is no bone, plus stacks.
func objects(prefix string, stacks ...node) node {
	geometry := func(kind string) node {
		return node{name: "Geometry", props: []any{int64(1), "\x00\x01Geometry", kind}, kids: []node{
			{name: "Vertices", props: []any{[]float64{0, 0, 0, 1, 0, 0, 0, 1, 0}}},
		}}
	}
	model := func(name, kind string) node {
		return node{name: "Model", props: []any{int64(2), name + "\x00\x01Model", kind}}
	}
	kids := []node{
		geometry("Mesh"), geometry("Mesh"), geometry("Shape"),
		model("body", "Mesh"),
		model(prefix+"Hips", "LimbNode"), model(prefix+"Spine", "LimbNode"), model(prefix+"Head", "LimbNode"),
	}
	return node{name: "Objects", kids: append(kids, stacks...)}
}

// animated is Walk (1 s), Idle from 1 s to 3.5 s and Walk again (0.5 s).
func animated(version uint32, prefix string) []byte {
	return binaryFBX(version,
		node{name: "FBXHeaderExtension", kids: []node{{name: "FBXVersion", props: []any{int64(version)}}}},
		objects(prefix, stack("Walk", 0, 1), stack("Idle", 1, 3.5), stack("Walk", 0, 0.5)),
	)
}

const asciiHead = `; FBX 7.4.0 project file
; ----------------------------------------------------

FBXHeaderExtension:  {
	FBXVersion: 7400
}
`

// asciiFBX is the same scene as animated, written as text.
func asciiFBX(prefix string, animations bool) []byte {
	var b strings.Builder
	b.WriteString(asciiHead + "Objects:  {\n")
	for i, kind := range []string{"Mesh", "Mesh", "Shape"} {
		fmt.Fprintf(&b, "\tGeometry: %d, \"Geometry::\", \"%s\" {\n\t\tVertices: *3 {\n\t\t\ta: 0,0,0\n\t\t} \n\t}\n", 100+i, kind)
	}
	fmt.Fprintf(&b, "\tModel: 200, \"Model::body\", \"Mesh\" {\n\t}\n")
	for i, bone := range []string{"Hips", "Spine", "Head"} {
		fmt.Fprintf(&b, "\tModel: %d, \"Model::%s%s\", \"LimbNode\" {\n\t\tVersion: 232\n\t}\n", 201+i, prefix, bone)
	}
	if animations {
		for i, s := range []struct {
			name        string
			start, stop int64
		}{{"Walk", 0, ktime}, {"Idle", ktime, ktime * 7 / 2}, {"Walk", 0, ktime / 2}} {
			fmt.Fprintf(&b, "\tAnimationStack: %d, \"AnimStack::%s\", \"\" {\n\t\tProperties70:  {\n", 300+i, s.name)
			if s.start != 0 {
				fmt.Fprintf(&b, "\t\t\tP: \"LocalStart\", \"KTime\", \"Time\", \"\",%d\n", s.start)
			}
			fmt.Fprintf(&b, "\t\t\tP: \"LocalStop\", \"KTime\", \"Time\", \"\",%d\n\t\t}\n\t}\n", s.stop)
		}
	}
	b.WriteString("}\n")
	return []byte(b.String())
}

func TestFBXMetadata(t *testing.T) {
	const length = 2500 * time.Millisecond
	for _, c := range []struct {
		name, prefix string
		data         []byte
	}{
		{"a_binary_7400_fbx_gives_clips_rig_counts_and_longest_clip", "mixamorig_", animated(7400, "mixamorig_")},
		{"a_binary_7500_fbx_with_64_bit_offsets_gives_clips_rig_counts_and_longest_clip", "CC_Base_", animated(7500, "CC_Base_")},
		{"an_ascii_fbx_gives_clips_counts_longest_clip_and_the_rig_Bip01_", "Bip01_", asciiFBX("Bip01_", true)},
		{"an_ascii_fbx_gives_clips_counts_longest_clip_and_the_rig_DEF-", "DEF-", asciiFBX("DEF-", true)},
	} {
		t.Run(c.name, func(t *testing.T) {
			wantProbe(t, "anim_01.fbx", c.data, length, riggedWant(c.prefix), false)
		})
	}
	t.Run("an_fbx_without_animations_gives_no_clips_and_no_duration", func(t *testing.T) {
		want := riggedWant("DEF-")
		delete(want, "clips")
		wantProbe(t, "a.fbx", binaryFBX(7400, objects("DEF-")), 0, want, false)
		wantProbe(t, "a.fbx", asciiFBX("DEF-", false), 0, want, false)
	})
	t.Run("an_fbx_cut_off_after_its_objects_keeps_what_they_say", func(t *testing.T) {
		links := node{name: "Connections", kids: []node{{name: "C", props: []any{"OO", int64(1), int64(2)}}}}
		whole := binaryFBX(7400, objects("mixamorig_", stack("Walk", 0, 1)), links)
		ascii := append(asciiFBX("mixamorig_", true), "Connections:  {\n\tC: \"OO\",1"...)
		want := riggedWant("mixamorig_")
		wantProbe(t, "a.fbx", ascii, length, want, false)
		want["clips"] = "Walk"
		// the last 30 bytes are the end of Connections and the closing record.
		wantProbe(t, "a.fbx", whole[:len(whole)-30], time.Second, want, false)
	})
	t.Run("an_fbx_cut_off_anywhere_does_not_panic", func(t *testing.T) {
		for _, data := range [][]byte{animated(7400, "DEF-"), animated(7500, "DEF-"), asciiFBX("DEF-", true)} {
			wantProbe(t, "a.fbx", data, length, riggedWant("DEF-"), false)
			for n := range data {
				_, _ = probe.Prober{}.Probe("a.fbx", bytes.NewReader(data[:n]), int64(n))
			}
		}
	})
	t.Run("a_corrupt_fbx_header_is_an_error_where_a_sound_one_is_not", func(t *testing.T) {
		good := animated(7400, "DEF-")
		wantProbe(t, "a.fbx", good, length, riggedWant("DEF-"), false)
		for name, data := range map[string][]byte{"not fbx": []byte("this is not an fbx file at all"), "cut header": good[:20], "empty": nil} {
			if _, err := (probe.Prober{}).Probe("a.fbx", bytes.NewReader(data), int64(len(data))); err == nil {
				t.Errorf("%s: Probe succeeded, want an error", name)
			}
		}
	})
}
