package audio_test

import (
	"bytes"
	"encoding/binary"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"burk/adapter/audio"
	"burk/testkit"
)

// wavParts returns a wav's "fmt " and "data" chunks.
func wavParts(t *testing.T, b []byte) (format, data []byte) {
	t.Helper()
	if len(b) < 12 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		t.Fatalf("%d bytes, not a wav", len(b))
	}
	if got := int(binary.LittleEndian.Uint32(b[4:])); got != len(b)-8 {
		t.Errorf("riff size %d, want %d", got, len(b)-8)
	}
	for at := 12; at+8 <= len(b); {
		id, n := string(b[at:at+4]), int(binary.LittleEndian.Uint32(b[at+4:]))
		if at+8+n > len(b) {
			t.Fatalf("chunk %q of %d bytes runs past the end", id, n)
		}
		switch id {
		case "fmt ":
			format = b[at+8 : at+8+n]
		case "data":
			data = b[at+8 : at+8+n]
		}
		at += 8 + n + n%2
	}
	if format == nil || data == nil {
		t.Fatal("wav with no fmt or no data chunk")
	}
	return format, data
}

func trim(t *testing.T, name string, data []byte) []byte {
	t.Helper()
	out, err := audio.Trimmer{FFmpeg: "ffmpeg"}.Trim(name, bytes.Clone(data), -50)
	if err != nil {
		t.Fatalf("Trim %s: %v", name, err)
	}
	return out
}

// sameWAV fails unless got holds want's format and samples.
func sameWAV(t *testing.T, got, want []byte) {
	t.Helper()
	gf, gd := wavParts(t, got)
	wf, wd := wavParts(t, want)
	if !bytes.Equal(gf[:16], wf[:16]) {
		t.Errorf("format % x, want % x", gf[:16], wf[:16])
	}
	if !bytes.Equal(gd, wd) {
		t.Errorf("%d bytes of samples, want %d, the tone and its padding unchanged", len(gd), len(wd))
	}
}

func TestTrimWAV(t *testing.T) {
	t.Run("leading_and_trailing_silence_is_cut_to_5_ms_around_the_tone", func(t *testing.T) {
		sameWAV(t, trim(t, "a/hit.wav", testkit.ToneWAV(4000, 800, 4000)), testkit.ToneWAV(40, 800, 40))
	})

	t.Run("padding_is_clamped_to_the_clip", func(t *testing.T) {
		sameWAV(t, trim(t, "hit.wav", testkit.ToneWAV(10, 800, 4000)), testkit.ToneWAV(10, 800, 40))
		sameWAV(t, trim(t, "hit.wav", testkit.ToneWAV(4000, 800, 0)), testkit.ToneWAV(40, 800, 0))
	})

	t.Run("an_upper_case_extension_is_a_wav_too", func(t *testing.T) {
		sameWAV(t, trim(t, "HIT.WAV", testkit.ToneWAV(400, 80, 400)), testkit.ToneWAV(40, 80, 40))
	})

	// -50 dB of 32768 is 103.6.
	t.Run("samples_at_or_below_minus_50_dB_are_silence_and_louder_ones_are_not", func(t *testing.T) {
		s := make([]int16, 1000)
		for i := range s {
			s[i] = 90
		}
		s[300], s[700] = 120, -120
		var in bytes.Buffer
		binary.Write(&in, binary.LittleEndian, s)
		var want bytes.Buffer
		binary.Write(&want, binary.LittleEndian, s[260:741])
		sameWAV(t, trim(t, "q.wav", testkit.PCMWAV(1, 8000, 1, 16, in.Bytes())), testkit.PCMWAV(1, 8000, 1, 16, want.Bytes()))
	})

	t.Run("a_frame_loud_in_either_channel_is_kept_whole", func(t *testing.T) {
		s := make([]int16, 2*1000)
		s[2*300] = 16000   // left of frame 300
		s[2*700+1] = 16000 // right of frame 700
		var in, want bytes.Buffer
		binary.Write(&in, binary.LittleEndian, s)
		binary.Write(&want, binary.LittleEndian, s[2*260:2*741])
		sameWAV(t, trim(t, "s.wav", testkit.PCMWAV(1, 8000, 2, 16, in.Bytes())), testkit.PCMWAV(1, 8000, 2, 16, want.Bytes()))
	})

	float := binary.LittleEndian.AppendUint32(nil, math.Float32bits(0.5))
	for _, c := range []struct {
		name          string
		format, bits  int
		silence, loud []byte
	}{
		{"8_bit", 1, 8, []byte{128}, []byte{228}},
		{"24_bit", 1, 24, []byte{0, 0, 0}, []byte{0, 0, 0x40}},
		{"32_bit_int", 1, 32, []byte{0, 0, 0, 0}, []byte{0, 0, 0, 0x40}},
		{"32_bit_float", 3, 32, []byte{0, 0, 0, 0}, float},
	} {
		t.Run(c.name+"_pcm_is_trimmed", func(t *testing.T) {
			clip := func(lead, tone, tail int) []byte {
				data := bytes.Join([][]byte{bytes.Repeat(c.silence, lead), bytes.Repeat(c.loud, tone), bytes.Repeat(c.silence, tail)}, nil)
				return testkit.PCMWAV(c.format, 8000, 1, c.bits, data)
			}
			sameWAV(t, trim(t, "b.wav", clip(400, 81, 400)), clip(40, 81, 40))
		})
	}

	t.Run("an_all_silent_clip_is_returned_unchanged", func(t *testing.T) {
		in := testkit.ToneWAV(4000, 0, 0)
		if out := trim(t, "quiet.wav", in); !bytes.Equal(out, in) {
			t.Errorf("%d bytes, want the %d of the input", len(out), len(in))
		}
	})
}

func TestTrimNotAudio(t *testing.T) {
	t.Run("a_file_that_is_not_audio_is_returned_unchanged", func(t *testing.T) {
		in := testkit.PNG(t, 8, 8)
		out, err := audio.Trimmer{}.Trim("Sprites/door.png", bytes.Clone(in), 0)
		if err != nil || !bytes.Equal(out, in) {
			t.Errorf("%d bytes, %v, want the input and no error", len(out), err)
		}
	})
}

func TestTrimWithoutFFmpeg(t *testing.T) {
	for _, ext := range []string{".ogg", ".mp3", ".flac"} {
		for _, bin := range []string{"", filepath.Join(t.TempDir(), "no-ffmpeg")} {
			t.Run("without_ffmpeg_"+ext+"_is_an_error_naming_both_"+filepath.Base(bin), func(t *testing.T) {
				_, err := audio.Trimmer{FFmpeg: bin}.Trim("hit"+ext, []byte("audio"), 0)
				if err == nil || !strings.Contains(err.Error(), "install ffmpeg") || !strings.Contains(err.Error(), ext) {
					t.Errorf("error %v, want one saying to install ffmpeg to trim %s", err, ext)
				}
			})
		}
	}
	t.Run("a_wav_needs_no_ffmpeg", func(t *testing.T) {
		out, err := audio.Trimmer{}.Trim("hit.wav", testkit.ToneWAV(400, 80, 400), 0)
		if err != nil {
			t.Fatalf("Trim: %v", err)
		}
		sameWAV(t, out, testkit.ToneWAV(40, 80, 40))
	})
}

// ffmpeg runs ffmpeg with args, failing t when it fails.
func ffmpeg(t *testing.T, bin string, args ...string) []byte {
	t.Helper()
	var out, errOut bytes.Buffer
	c := exec.Command(bin, append([]string{"-hide_banner", "-loglevel", "error", "-y"}, args...)...)
	c.Stdout, c.Stderr = &out, &errOut
	if err := c.Run(); err != nil {
		t.Fatalf("ffmpeg %q: %v: %s", args, err, errOut.String())
	}
	return out.Bytes()
}

// TestTrimWithFFmpeg trims a clip of 1 s of silence, 0.5 s of tone and 1 s of
// silence that ffmpeg encodes from ToneWAV. it is stereo: ffmpeg's own vorbis
// encoder takes nothing else.
func TestTrimWithFFmpeg(t *testing.T) {
	bin, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("no ffmpeg on PATH")
	}
	for _, c := range []struct {
		ext    string
		encode []string
		is     func([]byte) bool
	}{
		{".flac", []string{"-c:a", "flac"}, func(b []byte) bool { return bytes.HasPrefix(b, []byte("fLaC")) }},
		{".ogg", []string{"-c:a", "vorbis", "-strict", "-2"}, func(b []byte) bool {
			return bytes.HasPrefix(b, []byte("OggS")) && bytes.Contains(b, []byte("\x01vorbis"))
		}},
		{".mp3", []string{"-c:a", "libmp3lame"}, func(b []byte) bool {
			return bytes.HasPrefix(b, []byte("ID3")) || len(b) > 1 && b[0] == 0xff && b[1]&0xe0 == 0xe0
		}},
	} {
		t.Run(c.ext[1:]+"_is_trimmed_and_stays_"+c.ext[1:], func(t *testing.T) {
			dir := t.TempDir()
			src, enc := filepath.Join(dir, "src.wav"), filepath.Join(dir, "clip"+c.ext)
			if err := os.WriteFile(src, testkit.ToneWAV(8000, 4000, 8000), 0o644); err != nil {
				t.Fatal(err)
			}
			ffmpeg(t, bin, append(append([]string{"-i", src, "-ac", "2"}, c.encode...), enc)...)
			in, err := os.ReadFile(enc)
			if err != nil {
				t.Fatal(err)
			}
			out := trim(t, "clip"+c.ext, in)
			if !c.is(out) {
				t.Fatalf("the output is no %s: it starts % x", c.ext, out[:min(len(out), 8)])
			}
			got := filepath.Join(dir, "got"+c.ext)
			if err := os.WriteFile(got, out, 0o644); err != nil {
				t.Fatal(err)
			}
			// 8000 mono 16-bit samples a second.
			seconds := float64(len(ffmpeg(t, bin, "-i", got, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"))) / 16000
			if seconds < 0.45 || seconds > 0.75 {
				t.Errorf("%.3f s, want the 0.5 s tone and little more, of 2.5 s", seconds)
			}
		})
	}
}
