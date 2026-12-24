package probe_test

import (
	"bytes"
	"errors"
	"io"
	"reflect"
	"testing"
	"time"

	"burk/adapter/probe"
	"burk/domain/model"
	"burk/testkit"
)

// tolerance is how far a probed length may be from the true one.
const tolerance = 50 * time.Millisecond

// probeBytes probes data as the file called name.
func probeBytes(name string, data []byte) (model.Meta, error) {
	return probe.Prober{}.Probe(name, bytes.NewReader(data), int64(len(data)))
}

// frames is the length of n frames at rate.
func frames(n int64, rate int) time.Duration {
	return time.Duration(n) * time.Second / time.Duration(rate)
}

// kbps repeats bitrate n times: the frames of a cbr mp3.
func kbps(bitrate, n int) []int {
	out := make([]int, n)
	for i := range out {
		out[i] = bitrate
	}
	return out
}

// headerOnly yields data's first n bytes, then fails: a probe that reads past
// the header fails with it.
type headerOnly struct {
	data []byte
	n    int
}

func (h *headerOnly) Read(p []byte) (int, error) {
	if h.n <= 0 {
		return 0, errors.New("read past the header")
	}
	if len(p) > h.n {
		p = p[:h.n]
	}
	k := copy(p, h.data)
	h.data, h.n = h.data[k:], h.n-k
	return k, nil
}

func TestWidthAndHeight(t *testing.T) {
	cases := []struct {
		name string
		file string
		data []byte
		want model.Meta
	}{
		{"png_from_its_header", "tile.png", testkit.PNG(t, 64, 32), model.Meta{Width: 64, Height: 32}},
		{"jpg_from_its_header", "photo.jpg", testkit.JPEG(t, 40, 30), model.Meta{Width: 40, Height: 30}},
		{"gif_from_its_header", "anim.gif", testkit.GIF(t, 12, 10), model.Meta{Width: 12, Height: 10}},
		{"an_upper_case_extension_is_the_same_format", "TILE.PNG", testkit.PNG(t, 5, 7), model.Meta{Width: 5, Height: 7}},
		{"svg_from_width_and_height", "a.svg", testkit.SVG(`width="64" height="32"`), model.Meta{Width: 64, Height: 32}},
		{"svg_width_and_height_in_px", "b.svg", testkit.SVG(`width="64px" height="32px"`), model.Meta{Width: 64, Height: 32}},
		{"svg_from_its_viewbox_alone", "c.svg", testkit.SVG(`viewBox="0 0 48 24"`), model.Meta{Width: 48, Height: 24}},
		{"svg_viewbox_split_by_commas", "d.svg", testkit.SVG(`viewBox="0,0,48,24"`), model.Meta{Width: 48, Height: 24}},
		{"svg_percent_sizes_fall_back_to_the_viewbox", "e.svg", testkit.SVG(`width="100%" height="100%" viewBox="0 0 48 24"`), model.Meta{Width: 48, Height: 24}},
		{"svg_width_and_height_win_over_the_viewbox", "f.svg", testkit.SVG(`viewBox="0 0 48 24" width="96" height="48"`), model.Meta{Width: 96, Height: 48}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := probeBytes(c.file, c.data)
			if err != nil {
				t.Fatalf("Probe(%s): %v", c.file, err)
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Errorf("Probe(%s) = %+v, want %+v", c.file, got, c.want)
			}
		})
	}
}

func TestImagesAreReadOnlyToTheirHeader(t *testing.T) {
	cases := []struct {
		name string
		file string
		data []byte
	}{
		{"png", "big.png", testkit.PNG(t, 512, 512)},
		{"jpg", "big.jpg", testkit.JPEG(t, 512, 512)},
		{"gif", "big.gif", testkit.GIF(t, 512, 512)},
	}
	const header = 4096
	for _, c := range cases {
		t.Run(c.name+"_size_comes_from_its_first_4_kb", func(t *testing.T) {
			if len(c.data) < 4*header {
				t.Fatalf("testkit made a %d-byte %s, want one far larger than its header", len(c.data), c.file)
			}
			got, err := probe.Prober{}.Probe(c.file, &headerOnly{data: c.data, n: header}, int64(len(c.data)))
			if err != nil {
				t.Fatalf("Probe(%s) read past its first %d bytes: %v", c.file, header, err)
			}
			if want := (model.Meta{Width: 512, Height: 512}); !reflect.DeepEqual(got, want) {
				t.Errorf("Probe(%s) = %+v, want %+v", c.file, got, want)
			}
		})
	}
}

func TestDuration(t *testing.T) {
	vbr := append([]int{320}, kbps(32, 99)...) // a loud first frame, then quiet ones
	cases := []struct {
		name string
		file string
		data []byte
		want time.Duration
	}{
		{"wav_mono_8_bit", "a.wav", testkit.WAV(22050, 1, 8, 33075), 1500 * time.Millisecond},
		{"wav_stereo_16_bit_past_a_list_chunk", "b.wav", testkit.WAV(44100, 2, 16, 88200), 2 * time.Second},
		{"wav_stereo_24_bit", "c.wav", testkit.WAV(48000, 2, 24, 36000), 750 * time.Millisecond},
		{"flac_from_its_streaminfo", "a.flac", testkit.FLAC(44100, 2, 16, 132300), 3 * time.Second},
		{"flac_at_96_khz_24_bit", "b.flac", testkit.FLAC(96000, 1, 24, 120000), 1250 * time.Millisecond},
		{"ogg_vorbis_from_its_last_granule_position", "a.ogg", testkit.OggVorbis(44100, 2, 110250), 2500 * time.Millisecond},
		{"ogg_vorbis_at_22050_hz", "b.ogg", testkit.OggVorbis(22050, 1, 22050*4), 4 * time.Second},
		{"ogg_opus_at_48_khz_less_its_pre_skip", "c.ogg", testkit.OggOpus(2, 3840, 44100, 96000), 2 * time.Second},
		{"opus_counts_48_khz_whatever_its_input_rate", "d.ogg", testkit.OggOpus(1, 312, 16000, 48000*3), 3 * time.Second},
	}
	mp3s := []struct {
		name string
		m    testkit.MP3
	}{
		{"mp3_xing_counts_its_frames_not_the_first_bitrate", testkit.MP3{Rate: 44100, Bitrates: vbr, Header: testkit.Xing}},
		{"mp3_xing_in_a_mono_stream", testkit.MP3{Rate: 48000, Mono: true, Bitrates: append([]int{320}, kbps(48, 79)...), Header: testkit.Xing}},
		{"mp3_info_the_cbr_twin_of_xing", testkit.MP3{Rate: 44100, Bitrates: kbps(128, 80), Header: testkit.Info}},
		{"mp3_vbri_counts_its_frames", testkit.MP3{Rate: 44100, Bitrates: vbr, Header: testkit.VBRI}},
		{"mp3_mpeg_2_frames_hold_576_samples", testkit.MP3{Rate: 22050, Mono: true, Bitrates: append([]int{160}, kbps(16, 119)...), Header: testkit.Xing}},
		{"mp3_cbr_from_its_bitrate_and_size", testkit.MP3{Rate: 48000, Bitrates: kbps(128, 125)}},
		{"mp3_cbr_at_44100_hz", testkit.MP3{Rate: 44100, Bitrates: kbps(192, 150)}},
		{"mp3_cbr_leaves_out_its_id3v2_tag", testkit.MP3{Rate: 48000, Bitrates: kbps(64, 100), ID3: 4096}},
		{"mp3_xing_after_an_id3v2_tag", testkit.MP3{Rate: 44100, Bitrates: vbr, Header: testkit.Xing, ID3: 2048}},
	}
	for _, m := range mp3s {
		cases = append(cases, struct {
			name string
			file string
			data []byte
			want time.Duration
		}{m.name, "song.mp3", m.m.Bytes(), m.m.Duration()})
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := probeBytes(c.file, c.data)
			if err != nil {
				t.Fatalf("Probe(%s): %v", c.file, err)
			}
			if d := got.Duration - c.want; d < -tolerance || d > tolerance {
				t.Errorf("Probe(%s) duration = %v, want %v within %v", c.file, got.Duration, c.want, tolerance)
			}
			if got.Width != 0 || got.Height != 0 {
				t.Errorf("Probe(%s) = %+v, want no width or height for a sound", c.file, got)
			}
		})
	}
}

// TestFileProbeCannotRead: a file probe cannot read is an error, so the index
// keeps its row without metadata and counts it.
func TestFileProbeCannotRead(t *testing.T) {
	png := testkit.PNG(t, 64, 32)
	wav := testkit.WAV(22050, 1, 8, 22050)
	cases := []struct {
		name string
		file string
		data []byte
	}{
		{"an_empty_png", "empty.png", nil},
		{"a_png_that_is_text", "foo.png", []byte("foo png")},
		{"a_png_cut_before_its_size", "cut.png", png[:12]},
		{"a_jpg_that_is_text", "foo.jpg", []byte("not a jpeg at all")},
		{"a_gif_cut_in_its_header", "cut.gif", []byte("GIF89a\x10")},
		{"an_svg_that_is_not_xml", "foo.svg", []byte("this is not svg")},
		{"an_svg_whose_root_is_not_svg", "page.svg", []byte(`<?xml version="1.0"?><html><body/></html>`)},
		{"a_wav_that_is_text", "foo.wav", []byte("RIFF wav text")},
		{"a_wav_without_a_data_chunk", "nodata.wav", wav[:36]},
		{"a_flac_without_its_magic", "foo.flac", []byte("flac data here, no magic")},
		{"an_ogg_that_is_text", "foo.ogg", []byte("ogg data")},
		{"an_ogg_with_only_its_first_page", "head.ogg", testkit.OggVorbis(44100, 2, 44100)[:58]},
		{"an_mp3_without_a_frame", "foo.mp3", bytes.Repeat([]byte("mp3 "), 200)},
		{"a_format_the_probe_does_not_know", "notes.txt", []byte("hello")},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := probeBytes(c.file, c.data)
			if err == nil || err.Error() == "todo" {
				t.Errorf("Probe(%s) = %+v, %v; want an error saying why it cannot read it", c.file, got, err)
			}
		})
	}
}

// TestSvgWithoutASize: an svg with neither width and height nor a viewBox is
// a normal svg whose size is not known, not a file the probe cannot read: no
// error and no metadata, so the index keeps its row without a size and does
// not count it. a malformed svg still is an error (TestFileProbeCannotRead).
func TestSvgWithoutASize(t *testing.T) {
	cases := []struct {
		name string
		file string
		data []byte
	}{
		{"an_svg_with_neither_width_height_nor_a_viewbox_is_read_with_no_size", "nosize.svg", testkit.SVG(`id="logo"`)},
		{"an_svg_with_no_attributes_is_read_with_no_size", "bare.svg", []byte(`<svg><rect width="10" height="10"/></svg>`)},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := probeBytes(c.file, c.data)
			if err != nil {
				t.Fatalf("Probe(%s): %v; want no error: an svg without a size is readable", c.file, err)
			}
			if !reflect.DeepEqual(got, model.Meta{}) {
				t.Errorf("Probe(%s) = %+v, want no metadata", c.file, got)
			}
		})
	}
}

// TestProbeErrorsNameTheFile: the error says what was probed, so a count of
// unread files can be followed up.
func TestProbeErrorsNameTheFile(t *testing.T) {
	_, err := probe.Prober{}.Probe("Sprites/foo.png", io.LimitReader(bytes.NewReader([]byte("foo png")), 7), 7)
	if err == nil || !bytes.Contains([]byte(err.Error()), []byte("Sprites/foo.png")) {
		t.Errorf("Probe(Sprites/foo.png) error = %v, want one naming Sprites/foo.png", err)
	}
}
