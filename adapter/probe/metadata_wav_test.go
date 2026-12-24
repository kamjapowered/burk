package probe_test

import (
	"bytes"
	"encoding/binary"
	"io"
	"maps"
	"testing"
	"time"

	"burk/adapter/probe"
)

// wantProbe fails t unless the file called name probes, without an error, to
// the length want and exactly the metadata md, from a reader that seeks and,
// unless seekOnly, from one that does not, as a zip entry's.
func wantProbe(t *testing.T, name string, data []byte, want time.Duration, md map[string]string, seekOnly bool) {
	t.Helper()
	readers := map[string]io.Reader{"seeking": bytes.NewReader(data)}
	if !seekOnly {
		readers["streaming"] = struct{ io.Reader }{bytes.NewReader(data)}
	}
	for how, r := range readers {
		got, err := probe.Prober{}.Probe(name, r, int64(len(data)))
		if err != nil {
			t.Errorf("%s Probe(%s): %v", how, name, err)
			continue
		}
		if d := got.Duration - want; d < -tolerance || d > tolerance {
			t.Errorf("%s Probe(%s) duration = %v, want %v", how, name, got.Duration, want)
		}
		if !maps.Equal(got.Metadata, md) {
			t.Errorf("%s Probe(%s) metadata = %q, want %q", how, name, got.Metadata, md)
		}
	}
}

// riffChunk is a riff chunk: its id, its size, its body, padded to even.
func riffChunk(id string, body []byte) []byte {
	out := binary.LittleEndian.AppendUint32([]byte(id), uint32(len(body)))
	out = append(out, body...)
	if len(body)%2 == 1 {
		out = append(out, 0)
	}
	return out
}

// taggedWAV is a second of 8 kHz mono 8-bit pcm, with the chunks of before
// ahead of its data and those of after behind it.
func taggedWAV(before, after [][]byte) []byte {
	var f []byte
	for _, v := range []uint16{1, 1} {
		f = binary.LittleEndian.AppendUint16(f, v)
	}
	f = binary.LittleEndian.AppendUint32(f, 8000)
	f = binary.LittleEndian.AppendUint32(f, 8000)
	f = binary.LittleEndian.AppendUint16(f, 1)
	f = binary.LittleEndian.AppendUint16(f, 8)
	body := append([]byte("WAVE"), riffChunk("fmt ", f)...)
	body = append(body, bytes.Join(before, nil)...)
	body = append(body, riffChunk("data", make([]byte, 8000))...)
	body = append(body, bytes.Join(after, nil)...)
	return riffChunk("RIFF", body)
}

// infoList is a LIST/INFO chunk of the id, value pairs, each value ended by
// a nul.
func infoList(pairs ...string) []byte {
	body := []byte("INFO")
	for i := 0; i < len(pairs); i += 2 {
		body = append(body, riffChunk(pairs[i], append([]byte(pairs[i+1]), 0))...)
	}
	return riffChunk("LIST", body)
}

// bext is a broadcast extension chunk with the description, in its first 256
// bytes, nul-padded.
func bext(description string) []byte {
	body := make([]byte, 602)
	copy(body[:256], description)
	return riffChunk("bext", body)
}

// ixml is an iXML chunk whose USER element holds user.
func ixml(user string) []byte {
	return riffChunk("iXML", []byte(`<?xml version="1.0" encoding="UTF-8"?><BWFXML><IXML_VERSION>1.5</IXML_VERSION><USER>`+user+`</USER></BWFXML>`))
}

func TestWAVMetadata(t *testing.T) {
	info := infoList("INAM", "Door Slam", "IART", "Ana", "ICMT", "heavy oak", "IGNR", "Foley", "IKEY", "door; wood")
	infoWant := map[string]string{"title": "Door Slam", "artist": "Ana", "comment": "heavy oak", "genre": "Foley", "keywords": "door; wood"}
	desc := bext("a slammed cellar door")
	descWant := map[string]string{"description": "a slammed cellar door"}
	x := ixml("<CATEGORY>DOORS</CATEGORY><SUBCATEGORY>WOOD</SUBCATEGORY><NOTES>close mic</NOTES>")
	xWant := map[string]string{"category": "DOORS", "subcategory": "WOOD", "notes": "close mic"}
	all := map[string]string{}
	for _, m := range []map[string]string{infoWant, descWant, xWant} {
		maps.Copy(all, m)
	}
	cases := []struct {
		name     string
		data     []byte
		want     map[string]string
		seekOnly bool
	}{
		{"wav_list_info_before_data_gives_title_artist_comment_genre_and_keywords", taggedWAV([][]byte{info}, nil), infoWant, false},
		{"wav_bext_before_data_gives_the_description", taggedWAV([][]byte{desc}, nil), descWant, false},
		{"wav_ixml_before_data_gives_category_subcategory_and_notes", taggedWAV([][]byte{x}, nil), xWant, false},
		{"wav_list_info_after_data_is_read_by_a_seeking_reader", taggedWAV(nil, [][]byte{info}), infoWant, true},
		{"wav_bext_after_data_is_read_by_a_seeking_reader", taggedWAV(nil, [][]byte{desc}), descWant, true},
		{"wav_ixml_after_data_is_read_by_a_seeking_reader", taggedWAV(nil, [][]byte{x}), xWant, true},
		{"wav_chunks_on_both_sides_of_data_are_merged", taggedWAV([][]byte{desc}, [][]byte{info, x}), all, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			wantProbe(t, "SFX_04.wav", c.data, time.Second, c.want, c.seekOnly)
		})
	}
}

func TestCorruptWAVMetadata(t *testing.T) {
	good := infoList("INAM", "Door")
	want := map[string]string{"title": "Door"}
	// a LIST whose one entry says it is far longer than the LIST.
	overrun := riffChunk("LIST", append([]byte("INFOICMT"), 0xff, 0xff, 0xff, 0x7f, 'x', 'y'))
	// a chunk that says it is longer than what is left of the file.
	cut := append([]byte("iXML"), 0x00, 0x10, 0x00, 0x00, '<', 'B')
	cases := []struct {
		name     string
		data     []byte
		seekOnly bool
	}{
		{"a_wav_info_entry_overrunning_its_list_leaves_the_other_chunks_read", taggedWAV([][]byte{good, overrun}, nil), false},
		{"wav_ixml_that_is_not_xml_leaves_the_other_chunks_read", taggedWAV([][]byte{good, riffChunk("iXML", []byte("<BWFXML><USER"))}, nil), false},
		{"a_wav_bext_too_short_for_its_fields_leaves_the_other_chunks_read", taggedWAV([][]byte{good, riffChunk("bext", nil)}, nil), false},
		{"a_wav_chunk_cut_off_after_data_leaves_the_other_chunks_read", taggedWAV([][]byte{good}, [][]byte{cut}), true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			wantProbe(t, "a.wav", c.data, time.Second, want, c.seekOnly)
		})
	}
}
