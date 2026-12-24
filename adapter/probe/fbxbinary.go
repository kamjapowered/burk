package probe

import (
	"bufio"
	"encoding/binary"
	"io"
	"math"
)

// maxProps bounds the properties of one record read into memory. the records
// a scene is read from hold a few names and numbers.
const maxProps = 64 << 10

// fbxRecords reads a binary fbx's records in order, skipping by their end
// offsets what a scene does not need: geometry, curves, embedded media.
type fbxRecords struct {
	under io.Reader // what br reads, to seek past what br has not buffered
	br    *bufio.Reader
	pos   int64 // the offset of the next byte br gives
	wide  bool  // offsets and lengths are 64 bits, from version 7500
}

// fbxRecord is a record's header.
type fbxRecord struct {
	end   int64 // the offset after it and its children
	count int64 // of its properties
	size  int64 // of its properties, in bytes
	name  string
}

func (f *fbxRecords) read(p []byte) bool {
	n, err := io.ReadFull(f.br, p)
	f.pos += int64(n)
	return err == nil
}

// skipTo moves on to offset to. it says false when the file ends first.
func (f *fbxRecords) skipTo(to int64) bool {
	n := to - f.pos
	if n < 0 {
		return false
	}
	f.pos = to
	if buffered := int64(f.br.Buffered()); n > buffered {
		f.br.Discard(int(buffered))
		return skip(f.under, n-buffered) == nil
	}
	_, err := f.br.Discard(int(n))
	return err == nil
}

// next reads the header of a record that ends by limit. it says false at the
// record that ends a list, and where the file is cut short or its offsets
// cannot be.
func (f *fbxRecords) next(limit int64) (fbxRecord, bool) {
	var b [25]byte
	width := 4
	if f.wide {
		width = 8
	}
	head := b[:3*width+1]
	if !f.read(head) {
		return fbxRecord{}, false
	}
	field := func(i int) int64 {
		if f.wide {
			return int64(binary.LittleEndian.Uint64(head[i*width:]))
		}
		return int64(binary.LittleEndian.Uint32(head[i*width:]))
	}
	r := fbxRecord{end: field(0), count: field(1), size: field(2)}
	name := make([]byte, head[3*width])
	if r.end == 0 || !f.read(name) || r.size < 0 || r.end < f.pos || r.end > limit || r.size > r.end-f.pos {
		return fbxRecord{}, false
	}
	r.name = string(name)
	return r, true
}

// each calls visit with every record of the list that ends at end, then moves
// past whatever of it visit left unread.
func (f *fbxRecords) each(end int64, visit func(fbxRecord)) {
	for f.pos < end {
		r, ok := f.next(end)
		if !ok {
			return
		}
		visit(r)
		if !f.skipTo(r.end) {
			return
		}
	}
}

// props reads r's properties: a string for text, an int64 for a long, nil for
// any other. it says false for a list that is too large, cut short or not the
// size its record declares, and leaves the reader after that size.
func (f *fbxRecords) props(r fbxRecord) ([]any, bool) {
	if r.size > maxProps {
		f.skipTo(f.pos + r.size)
		return nil, false
	}
	b := make([]byte, r.size)
	if !f.read(b) {
		return nil, false
	}
	valid := true
	take := func(n int) []byte {
		if n < 0 || n > len(b) {
			valid, b = false, nil
			return nil
		}
		p := b[:n]
		b = b[n:]
		return p
	}
	u32 := func() int {
		if p := take(4); p != nil {
			return int(binary.LittleEndian.Uint32(p))
		}
		return -1
	}
	var out []any
	for n := int64(0); n < r.count && valid; n++ {
		kind := take(1)
		if kind == nil {
			break
		}
		var v any
		switch kind[0] {
		case 'S', 'R':
			v = string(take(u32()))
		case 'L':
			if p := take(8); p != nil {
				v = int64(binary.LittleEndian.Uint64(p))
			}
		case 'D':
			take(8)
		case 'I', 'F':
			take(4)
		case 'Y':
			take(2)
		case 'C', 'B':
			take(1)
		case 'f', 'd', 'l', 'i', 'b', 'c':
			// an array: its length, its encoding, then its bytes' length.
			take(8)
			take(u32())
		default:
			valid = false
		}
		out = append(out, v)
	}
	if !valid || len(b) > 0 || int64(len(out)) != r.count {
		return nil, false
	}
	return out, true
}

// text is the string at props[i], "" when there is none.
func text(props []any, i int) string {
	if i < 0 || i >= len(props) {
		return ""
	}
	s, _ := props[i].(string)
	return s
}

// binaryScene reads the records of a binary fbx from br, which reads under
// and holds the file from its start.
func binaryScene(under io.Reader, br *bufio.Reader) scene {
	f := &fbxRecords{under: under, br: br}
	var s scene
	var head [len(fbxMagic) + 4]byte
	if !f.read(head[:]) {
		return s
	}
	f.wide = binary.LittleEndian.Uint32(head[len(fbxMagic):]) >= 7500
	for {
		r, ok := f.next(math.MaxInt64)
		if !ok {
			return s
		}
		if r.name == "Objects" && f.skipTo(f.pos+r.size) {
			f.each(r.end, func(o fbxRecord) { f.object(&s, o) })
			return s
		}
		if !f.skipTo(r.end) {
			return s
		}
	}
}

// object adds the record r under Objects to s.
func (f *fbxRecords) object(s *scene, r fbxRecord) {
	if r.name != "Geometry" && r.name != "Model" && r.name != "AnimationStack" {
		return
	}
	// an id, a name and a class; version 6 has no id.
	props, ok := f.props(r)
	if !ok {
		return
	}
	i := len(props) - 2
	s.add(fbxObject{record: r.name, name: objectName(text(props, i)), class: text(props, i+1)})
	if r.name != "AnimationStack" {
		return
	}
	var time span
	f.each(r.end, func(list fbxRecord) {
		if list.name != "Properties70" || !f.skipTo(f.pos+list.size) {
			return
		}
		f.each(list.end, func(p fbxRecord) {
			// name, type, label, flags, value
			if v, ok := f.props(p); ok && len(v) == 5 {
				value, _ := v[4].(int64)
				time.set(text(v, 0), value)
			}
		})
	})
	s.lasts(float64(time.stop-time.start), ticks)
}
