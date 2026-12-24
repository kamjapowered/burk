package probe_test

import (
	"encoding/binary"
	"reflect"
	"testing"

	"burk/domain/model"
	"burk/testkit"
)

// TestCorruptCounts: a header whose count is maxed out would overflow a
// length or make an absurd one; it is unreadable, never a negative or
// absurd length.
func TestCorruptCounts(t *testing.T) {
	xing := testkit.MP3{Rate: 44100, Bitrates: kbps(128, 10), Header: testkit.Xing}.Bytes()
	binary.BigEndian.PutUint32(xing[4+32+8:], 0xffffffff) // the Xing frame count
	cases := []struct {
		name string
		file string
		data []byte
	}{
		{"a_flac_whose_sample_count_is_maxed", "max.flac", testkit.FLAC(44100, 2, 16, 1<<36-1)},
		{"an_ogg_whose_last_granule_is_huge", "max.ogg", testkit.OggVorbis(44100, 2, 1<<60)},
		{"an_mp3_whose_xing_frame_count_is_maxed", "max.mp3", xing},
		{"a_wav_whose_byte_rate_makes_it_days_long", "slow.wav", testkit.WAV(1, 1, 8, 90000)},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := probeBytes(c.file, c.data)
			if err == nil {
				t.Errorf("Probe(%s) = %+v, want an error: the header is corrupt", c.file, got)
			}
			if !reflect.DeepEqual(got, model.Meta{}) {
				t.Errorf("Probe(%s) = %+v, want no metadata", c.file, got)
			}
		})
	}
}
