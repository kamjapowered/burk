package probe_test

import (
	"bytes"
	"encoding/binary"
	"testing"
	"time"

	"burk/testkit"
)

// vorbisComments is a vorbis comment list that says it holds count entries
// and then holds entries.
func vorbisComments(count int, entries ...string) []byte {
	str := func(b []byte, s string) []byte {
		return append(binary.LittleEndian.AppendUint32(b, uint32(len(s))), s...)
	}
	out := binary.LittleEndian.AppendUint32(str(nil, "burk test"), uint32(count))
	for _, e := range entries {
		out = str(out, e)
	}
	return out
}

// taggedFLAC is two seconds of testkit's flac with a VORBIS_COMMENT block of
// list after its STREAMINFO.
func taggedFLAC(list []byte) []byte {
	const streaminfoEnd = 4 + 4 + 34
	base := testkit.FLAC(44100, 2, 16, 88200)
	n := len(list)
	out := append([]byte{}, base[:streaminfoEnd]...)
	out = append(out, 4, byte(n>>16), byte(n>>8), byte(n))
	out = append(out, list...)
	return append(out, base[streaminfoEnd:]...)
}

// oggPageOf is an ogg page holding packet whole. its crc is left 0: a probe
// does not check it.
func oggPageOf(flags byte, granule uint64, seq uint32, packet []byte) []byte {
	out := append([]byte("OggS"), 0, flags)
	out = binary.LittleEndian.AppendUint64(out, granule)
	out = binary.LittleEndian.AppendUint32(out, 7) // the serial
	out = binary.LittleEndian.AppendUint32(out, seq)
	out = append(out, 0, 0, 0, 0, byte(len(packet)/255+1))
	out = append(out, bytes.Repeat([]byte{255}, len(packet)/255)...)
	out = append(out, byte(len(packet)%255))
	return append(out, packet...)
}

// taggedOgg is two seconds of ogg vorbis whose comment header holds list.
func taggedOgg(list []byte) []byte {
	id := []byte("\x01vorbis\x00\x00\x00\x00\x02")
	id = binary.LittleEndian.AppendUint32(id, 44100)
	id = append(id, make([]byte, 12)...)
	id = append(id, 0xb8, 0x01)
	comment := append(append([]byte("\x03vorbis"), list...), 1)
	return bytes.Join([][]byte{
		oggPageOf(0x02, 0, 0, id),
		oggPageOf(0, 0, 1, comment),
		oggPageOf(0, 0, 2, append([]byte("\x05vorbis"), make([]byte, 40)...)),
		oggPageOf(0x04, 88200, 3, make([]byte, 700)),
	}, nil)
}

// vorbisFiles are the two formats whose tags are vorbis comments.
var vorbisFiles = []struct {
	format string
	build  func([]byte) []byte
}{{"ogg", taggedOgg}, {"flac", taggedFLAC}}

func TestVorbisCommentMetadata(t *testing.T) {
	entries := []string{
		"TITLE=Door Slam", "Artist=Ana", "genre=Foley", "CoMmEnT=heavy oak = solid",
		"DESCRIPTION=a slammed door", "KEYWORDS=door wood", "Category=DOORS", "SUBCATEGORY=WOOD",
	}
	want := map[string]string{
		"title": "Door Slam", "artist": "Ana", "genre": "Foley", "comment": "heavy oak = solid",
		"description": "a slammed door", "keywords": "door wood", "category": "DOORS", "subcategory": "WOOD",
	}
	list := vorbisComments(len(entries), entries...)
	for _, f := range vorbisFiles {
		t.Run(f.format+"_vorbis_comment_keys_in_any_case_map_to_the_canonical_lower_case_keys", func(t *testing.T) {
			wantProbe(t, "SFX_04."+f.format, f.build(list), 2*time.Second, want, false)
		})
	}
}

func TestCorruptVorbisCommentMetadata(t *testing.T) {
	overrun := append(vorbisComments(2, "TITLE=Door"), 0xff, 0xff, 0xff, 0x7f, 'x')
	cases := []struct {
		name string
		list []byte
	}{
		{"comment_entry_overrunning_its_list_leaves_the_earlier_entries_read", overrun},
		{"comment_count_past_the_list_end_leaves_the_entries_there_read", vorbisComments(1<<30, "TITLE=Door")},
		{"comment_entry_without_an_equals_sign_is_passed_over", vorbisComments(2, "nonsense", "TITLE=Door")},
	}
	for _, f := range vorbisFiles {
		for _, c := range cases {
			t.Run(f.format+"_"+c.name, func(t *testing.T) {
				wantProbe(t, "a."+f.format, f.build(c.list), 2*time.Second, map[string]string{"title": "Door"}, false)
			})
		}
	}
}
