package probe_test

import (
	"bytes"
	"encoding/binary"
	"testing"
	"unicode/utf16"

	"burk/testkit"
)

// syncsafe is n in id3v2's 4 bytes of 7 bits.
func syncsafe(n int) []byte {
	return []byte{byte(n >> 21 & 0x7f), byte(n >> 14 & 0x7f), byte(n >> 7 & 0x7f), byte(n & 0x7f)}
}

// id3Frame is a frame of an id3v2 tag of version 3, its size a plain
// integer, or 4, its size syncsafe.
func id3Frame(version byte, id string, body []byte) []byte {
	out := []byte(id)
	if version == 4 {
		out = append(out, syncsafe(len(body))...)
	} else {
		out = binary.BigEndian.AppendUint32(out, uint32(len(body)))
	}
	return append(append(out, 0, 0), body...)
}

// id3Tag is an id3v2 tag of version holding frames, then padding.
func id3Tag(version byte, frames ...[]byte) []byte {
	body := append(bytes.Join(frames, nil), make([]byte, 32)...)
	out := append([]byte{'I', 'D', '3', version, 0, 0}, syncsafe(len(body))...)
	return append(out, body...)
}

// latin is a text frame's body in iso-8859-1.
func latin(s string) []byte { return append([]byte{0}, s...) }

// wide is a text frame's body in utf-16 with a byte order mark.
func wide(s string) []byte {
	out := []byte{1, 0xff, 0xfe}
	for _, u := range utf16.Encode([]rune(s)) {
		out = binary.LittleEndian.AppendUint16(out, u)
	}
	return out
}

// comm is a COMM frame's body: the encoding, the language, an empty short
// description, the comment.
func comm(s string) []byte { return append([]byte("\x03eng\x00"), s...) }

// id3v1 is the 128-byte tag at an mp3's end.
func id3v1(title, artist, comment string, genre byte) []byte {
	out := make([]byte, 128)
	copy(out, "TAG")
	copy(out[3:33], title)
	copy(out[33:63], artist)
	copy(out[97:127], comment)
	out[127] = genre
	return out
}

func TestMP3Metadata(t *testing.T) {
	song := testkit.MP3{Rate: 48000, Bitrates: kbps(128, 125)}
	audio, long := song.Bytes(), song.Duration()
	join := func(parts ...[]byte) []byte { return bytes.Join(parts, nil) }
	full := map[string]string{"title": "Door Slam", "artist": "Ana", "genre": "Foley", "comment": "heavy oak"}
	v1 := id3v1("Old Title", "Old Artist", "old comment", 17) // 17 is Rock
	v1Want := map[string]string{"title": "Old Title", "artist": "Old Artist", "genre": "Rock", "comment": "old comment"}
	tag := func(v byte) []byte {
		return id3Tag(v,
			id3Frame(v, "TIT2", latin("Door Slam")),
			id3Frame(v, "TPE1", latin("Ana")),
			id3Frame(v, "TCON", latin("Foley")),
			id3Frame(v, "COMM", comm("heavy oak")))
	}
	longTitle := string(bytes.Repeat([]byte("slam "), 40)) + "end" // a size that differs when syncsafe
	cases := []struct {
		name     string
		data     []byte
		want     map[string]string
		seekOnly bool
	}{
		{"mp3_id3v2_3_gives_title_artist_genre_and_comment", join(tag(3), audio), full, false},
		{"mp3_id3v2_4_gives_title_artist_genre_and_comment", join(tag(4), audio), full, false},
		{"mp3_id3v2_3_frame_sizes_are_plain_integers", join(id3Tag(3, id3Frame(3, "TIT2", latin(longTitle))), audio), map[string]string{"title": longTitle}, false},
		{"mp3_id3v2_4_frame_sizes_are_syncsafe", join(id3Tag(4, id3Frame(4, "TIT2", latin(longTitle))), audio), map[string]string{"title": longTitle}, false},
		{"mp3_id3v2_utf_16_text_is_decoded", join(id3Tag(3, id3Frame(3, "TIT2", wide("Puerta café"))), audio), map[string]string{"title": "Puerta café"}, false},
		{"mp3_id3v1_is_read_when_there_is_no_id3v2", join(audio, v1), v1Want, true},
		{"mp3_id3v2_wins_over_id3v1", join(tag(3), audio, v1), full, true},
		{"mp3_id3v1_fills_what_id3v2_leaves_out", join(id3Tag(3, id3Frame(3, "TIT2", latin("Door Slam"))), audio, v1),
			map[string]string{"title": "Door Slam", "artist": "Old Artist", "genre": "Rock", "comment": "old comment"}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			wantProbe(t, "SFX_04.mp3", c.data, long, c.want, c.seekOnly)
		})
	}
}

func TestCorruptMP3Metadata(t *testing.T) {
	song := testkit.MP3{Rate: 48000, Bitrates: kbps(128, 125)}
	// a frame that says it is longer than what is left of its tag.
	overrun := append([]byte("TPE1"), 0x00, 0x10, 0x00, 0x00, 0, 0, 0, 'x')
	cases := []struct {
		name string
		tag  []byte
	}{
		{"an_mp3_id3v2_frame_overrunning_its_tag_leaves_the_earlier_frames_read", id3Tag(3, id3Frame(3, "TIT2", latin("Door")), overrun)},
		{"an_empty_mp3_id3v2_text_frame_leaves_the_other_frames_read", id3Tag(3, id3Frame(3, "TPE1", nil), id3Frame(3, "COMM", []byte{0}), id3Frame(3, "TIT2", latin("Door")))},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			data := append(append([]byte{}, c.tag...), song.Bytes()...)
			wantProbe(t, "a.mp3", data, song.Duration(), map[string]string{"title": "Door"}, false)
		})
	}
}
