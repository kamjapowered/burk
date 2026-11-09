package probe_test

import (
	"bytes"
	"io"
	"testing"
	"time"

	"burk/adapter/probe"
	"burk/testkit"
)

// stream hides a reader's Seek: a deflated zip entry can only be read on.
type stream struct{ io.Reader }

func TestDurationWithoutSeeking(t *testing.T) {
	vbr := append([]int{320}, kbps(32, 99)...)
	cbr := testkit.MP3{Rate: 48000, Bitrates: kbps(64, 100), ID3: 4096}
	xing := testkit.MP3{Rate: 44100, Bitrates: vbr, Header: testkit.Xing, ID3: 2048}
	cases := []struct {
		name string
		file string
		data []byte
		want time.Duration
	}{
		{"wav_past_a_list_chunk", "a.wav", testkit.WAV(44100, 2, 16, 88200), 2 * time.Second},
		{"flac", "a.flac", testkit.FLAC(44100, 2, 16, 132300), 3 * time.Second},
		{"ogg_vorbis", "a.ogg", testkit.OggVorbis(44100, 2, 110250), 2500 * time.Millisecond},
		{"ogg_opus", "b.ogg", testkit.OggOpus(2, 3840, 44100, 96000), 2 * time.Second},
		{"mp3_cbr_after_an_id3v2_tag", "a.mp3", cbr.Bytes(), cbr.Duration()},
		{"mp3_xing_after_an_id3v2_tag", "b.mp3", xing.Bytes(), xing.Duration()},
	}
	for _, c := range cases {
		t.Run(c.name+"_from_a_reader_that_cannot_seek", func(t *testing.T) {
			got, err := probe.Prober{}.Probe(c.file, stream{bytes.NewReader(c.data)}, int64(len(c.data)))
			if err != nil {
				t.Fatalf("Probe(%s): %v", c.file, err)
			}
			if d := got.Duration - c.want; d < -tolerance || d > tolerance {
				t.Errorf("Probe(%s) duration = %v, want %v within %v", c.file, got.Duration, c.want, tolerance)
			}
		})
	}
}
