package testkit

import (
	"bytes"
	"encoding/binary"
	"sort"
	"unicode/utf16"
)

// TTF returns a tiny TrueType font a browser loads: printable ascii, space
// to tilde, all drawn as one box glyph twice as wide as the font's em, so a
// line set in it is plainly wider than in any fallback font. family is its
// name table's family. the tables are the ten a browser's sanitizer wants,
// written from the OpenType spec, checksums included.
func TTF(family string) []byte {
	const (
		upem    = 1000
		advance = 2000 // the box glyph's advance: two ems
		first   = 0x20
		last    = 0x7e
	)
	be := func(vs ...any) []byte {
		var b bytes.Buffer
		for _, v := range vs {
			binary.Write(&b, binary.BigEndian, v)
		}
		return b.Bytes()
	}

	// glyph 0 (.notdef) is empty; glyph 1 is the box, four on-curve points.
	box := be(int16(1), int16(100), int16(0), int16(1900), int16(700), // contours, bbox
		uint16(3), uint16(0), // the contour's last point, no instructions
		uint8(1), uint8(1), uint8(1), uint8(1), // on-curve, long x and y
		int16(100), int16(0), int16(1800), int16(0), // x deltas
		int16(0), int16(700), int16(0), int16(-700), // y deltas
	)
	if len(box)%2 == 1 {
		box = append(box, 0)
	}
	glyf := box
	loca := be(uint16(0), uint16(0), uint16(len(box)/2)) // short offsets

	head := be(uint32(0x00010000), uint32(0x00010000), uint32(0), uint32(0x5f0f3cf5),
		uint16(0x000b), uint16(upem), int64(0), int64(0),
		int16(0), int16(0), int16(1900), int16(700),
		uint16(0), uint16(8), int16(2), int16(0), int16(0))
	hhea := be(uint32(0x00010000), int16(800), int16(-200), int16(0),
		uint16(advance), int16(0), int16(100), int16(1900),
		int16(1), int16(0), int16(0), int16(0), int16(0), int16(0), int16(0),
		int16(0), uint16(2))
	hmtx := be(uint16(upem/2), int16(0), uint16(advance), int16(100))
	maxp := be(uint32(0x00010000), uint16(2), uint16(4), uint16(1), uint16(0), uint16(0),
		uint16(2), uint16(0), uint16(0), uint16(0), uint16(0), uint16(0), uint16(0), uint16(0), uint16(0))
	os2 := be(uint16(4), int16(advance), uint16(400), uint16(5), uint16(0),
		int16(650), int16(600), int16(0), int16(75), int16(650), int16(600), int16(0), int16(350),
		int16(50), int16(250), int16(0),
		[10]byte{}, uint32(1), uint32(0), uint32(0), uint32(0), [4]byte{'b', 'u', 'r', 'k'},
		uint16(0x0040), uint16(first), uint16(last),
		int16(800), int16(-200), int16(0), uint16(800), uint16(200),
		uint32(1), uint32(0), int16(500), int16(700), uint16(0), uint16(first), uint16(1))
	post := be(uint32(0x00030000), uint32(0), int16(-100), int16(50),
		uint32(0), uint32(0), uint32(0), uint32(0), uint32(0))

	// cmap: one (3,1) format 4 subtable, every printable char to the box.
	n := last - first + 1
	ids := make([]uint16, n)
	for i := range ids {
		ids[i] = 1
	}
	sub := be(uint16(4), uint16(14+2*2*4+2+2*n), uint16(0),
		uint16(4), uint16(4), uint16(1), uint16(0), // segCountX2, searchRange, entrySelector, rangeShift
		uint16(last), uint16(0xffff), uint16(0),
		uint16(first), uint16(0xffff),
		int16(0), int16(1),
		uint16(4), uint16(0), // the first segment's ids start right after idRangeOffset
		ids)
	cmap := append(be(uint16(0), uint16(1), uint16(3), uint16(1), uint32(12)), sub...)

	// name: the family, its style, the full and postscript names, in utf-16.
	names := []struct {
		id   uint16
		text string
	}{{1, family}, {2, "Regular"}, {4, family + " Regular"}, {6, family + "-Regular"}}
	var strs bytes.Buffer
	nameRecs := be(uint16(0), uint16(len(names)), uint16(6+12*len(names)))
	for _, nm := range names {
		s := be(utf16.Encode([]rune(nm.text)))
		nameRecs = append(nameRecs, be(uint16(3), uint16(1), uint16(0x0409), nm.id, uint16(len(s)), uint16(strs.Len()))...)
		strs.Write(s)
	}
	name := append(nameRecs, strs.Bytes()...)

	tables := map[string][]byte{
		"OS/2": os2, "cmap": cmap, "glyf": glyf, "head": head, "hhea": hhea,
		"hmtx": hmtx, "loca": loca, "maxp": maxp, "name": name, "post": post,
	}
	tags := make([]string, 0, len(tables))
	for tag := range tables {
		tags = append(tags, tag)
	}
	sort.Strings(tags)

	var out bytes.Buffer
	out.Write(be(uint32(0x00010000), uint16(len(tags)), uint16(128), uint16(3), uint16(len(tags)*16-128)))
	offset := 12 + 16*len(tags)
	var body bytes.Buffer
	headAt := 0
	for _, tag := range tags {
		t := tables[tag]
		if tag == "head" {
			headAt = offset
		}
		out.WriteString(tag)
		out.Write(be(fontChecksum(t), uint32(offset), uint32(len(t))))
		body.Write(t)
		for body.Len()%4 != 0 {
			body.WriteByte(0)
		}
		offset = 12 + 16*len(tags) + body.Len()
	}
	out.Write(body.Bytes())
	font := out.Bytes()
	binary.BigEndian.PutUint32(font[headAt+8:], 0xb1b0afba-fontChecksum(font))
	return font
}

// fontChecksum is the OpenType table checksum: the sum of b's big-endian
// uint32s, b padded with zeros to a multiple of four.
func fontChecksum(b []byte) uint32 {
	var sum uint32
	for i := 0; i < len(b); i += 4 {
		var w [4]byte
		copy(w[:], b[i:])
		sum += binary.BigEndian.Uint32(w[:])
	}
	return sum
}
