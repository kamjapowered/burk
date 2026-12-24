package probe

import (
	"bufio"
	"bytes"
	"errors"
	"io"
	"strings"

	"burk/domain/model"
)

// fbxMagic starts a binary fbx; its version follows in 4 bytes.
const fbxMagic = "Kaydara FBX Binary  \x00\x1a\x00"

// ticks is fbx's unit of time, this many a second.
const ticks = 46186158000

// fbxScene reads a binary or ascii fbx up to the end of its Objects, which
// hold all a scene needs. a file cut short or malformed after its header
// gives what was read before that.
func fbxScene(r io.Reader) (model.Meta, error) {
	br := bufio.NewReaderSize(r, 32<<10)
	head, err := br.Peek(len(fbxMagic) + 4)
	var s scene
	switch {
	case bytes.HasPrefix(head, []byte(fbxMagic)) && err == nil:
		s = binaryScene(r, br)
	case isASCIIFBX(br):
		s = asciiScene(br)
	default:
		return model.Meta{}, errors.New("not an fbx file")
	}
	return s.meta(), nil
}

// fbxObject is one object of a scene: a record under Objects.
type fbxObject struct {
	record string // Geometry, Model, AnimationStack
	name   string // without its class
	class  string // Mesh, LimbNode, …
}

// add counts o. an animation's length comes later, from its properties.
func (s *scene) add(o fbxObject) {
	switch {
	case o.record == "Geometry" && o.class == "Mesh":
		s.meshes++
	case o.record == "Model" && (o.class == "LimbNode" || o.class == "Limb"):
		s.bone(o.name)
	case o.record == "AnimationStack":
		s.clip(o.name)
	}
}

// objectName is an object's name without the class binary files put after
// it and ascii ones before it.
func objectName(s string) string {
	s, _, _ = strings.Cut(s, "\x00\x01")
	for _, class := range []string{"Model::", "AnimStack::"} {
		s = strings.TrimPrefix(s, class)
	}
	return s
}

// span is an animation's LocalStart and LocalStop, in ticks. an exporter
// leaves out a zero start.
type span struct{ start, stop int64 }

// set takes the property called name of an AnimationStack.
func (p *span) set(name string, value int64) {
	switch name {
	case "LocalStart":
		p.start = value
	case "LocalStop":
		p.stop = value
	}
}
