package probe

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strconv"

	"burk/domain/model"
)

// maxJSON bounds the JSON chunk read into memory.
const maxJSON = 64 << 20

// gltf is the part of a gltf document a scene is read from.
type gltf struct {
	Meshes []struct{} `json:"meshes"`
	Nodes  []struct {
		Name string `json:"name"`
	} `json:"nodes"`
	Skins []struct {
		Joints []index `json:"joints"`
	} `json:"skins"`
	Accessors []struct {
		Max []float64 `json:"max"`
	} `json:"accessors"`
	Animations []struct {
		Name     string `json:"name"`
		Samplers []struct {
			Input index `json:"input"` // the accessor of its key times
		} `json:"samplers"`
	} `json:"animations"`
}

// index points into one of a document's lists. it is not ok when it is
// missing, null or not an integer, which must not read as 0.
type index struct {
	n  int
	ok bool
}

func (i *index) UnmarshalJSON(b []byte) error {
	n, err := strconv.Atoi(string(b))
	*i = index{n, err == nil}
	return nil
}

// in says whether i points into a list of length n.
func (i index) in(n int) bool { return i.ok && i.n >= 0 && i.n < n }

// glbScene reads a binary gltf of size bytes: its header and its JSON chunk,
// never the binary chunk after it.
func glbScene(r io.Reader, size int64) (model.Meta, error) {
	var head [20]byte // the file's header, then the first chunk's
	if err := readFull(r, head[:]); err != nil {
		return model.Meta{}, err
	}
	le := binary.LittleEndian
	if string(head[:4]) != "glTF" || le.Uint32(head[4:]) != 2 || string(head[16:]) != "JSON" {
		return model.Meta{}, errors.New("not a binary gltf 2 file")
	}
	total, n := int64(le.Uint32(head[8:])), int64(le.Uint32(head[12:]))
	if total < int64(len(head)) || n > total-int64(len(head)) {
		return model.Meta{}, fmt.Errorf("a JSON chunk of %d bytes in a declared length of %d", n, total)
	}
	if n > maxJSON || n > size-int64(len(head)) {
		return model.Meta{}, fmt.Errorf("a JSON chunk of %d bytes in a file of %d", n, size)
	}
	text, err := io.ReadAll(io.LimitReader(r, n))
	if err != nil {
		return model.Meta{}, err
	}
	if int64(len(text)) < n {
		return model.Meta{}, errTruncated
	}
	var doc gltf
	// a field of an unexpected type is left out: the others are still filled.
	var mistyped *json.UnmarshalTypeError
	if err := json.Unmarshal(text, &doc); err != nil && !errors.As(err, &mistyped) {
		return model.Meta{}, err
	}
	s := doc.scene()
	return s.meta(), nil
}

// scene is what doc holds. an index that points at nothing is left out.
func (doc *gltf) scene() scene {
	s := scene{meshes: len(doc.Meshes)}
	joints := make([]bool, len(doc.Nodes))
	for _, skin := range doc.Skins {
		for _, j := range skin.Joints {
			if j.in(len(joints)) && !joints[j.n] {
				joints[j.n] = true
				s.bone(doc.Nodes[j.n].Name)
			}
		}
	}
	for _, a := range doc.Animations {
		s.clip(a.Name)
		for _, sampler := range a.Samplers {
			i := sampler.Input
			if i.in(len(doc.Accessors)) && len(doc.Accessors[i.n].Max) > 0 {
				s.lasts(doc.Accessors[i.n].Max[0], 1)
			}
		}
	}
	return s
}
