package audio_test

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/adapter/audio"
	"burk/testkit"
)

// riffChunk is one chunk of a wav built or read here.
type riffChunk struct {
	id   string
	body []byte
}

// riff returns a wav of chunks, each padded to an even size.
func riff(chunks ...riffChunk) []byte {
	b := []byte("RIFF\x00\x00\x00\x00WAVE")
	for _, c := range chunks {
		b = append(b, c.id...)
		b = binary.LittleEndian.AppendUint32(b, uint32(len(c.body)))
		b = append(b, c.body...)
		if len(c.body)%2 == 1 {
			b = append(b, 0)
		}
	}
	binary.LittleEndian.PutUint32(b[4:], uint32(len(b)-8))
	return b
}

// riffChunks returns the chunks of the well-formed wav b.
func riffChunks(t *testing.T, b []byte) []riffChunk {
	t.Helper()
	wavParts(t, b) // fails t when a chunk runs past the end
	var chunks []riffChunk
	for at := 12; at+8 <= len(b); {
		n := int(binary.LittleEndian.Uint32(b[at+4:]))
		chunks = append(chunks, riffChunk{string(b[at : at+4]), b[at+8 : at+8+n]})
		at += 8 + n + n%2
	}
	return chunks
}

func chunkIDs(chunks []riffChunk) []string {
	var ids []string
	for _, c := range chunks {
		ids = append(ids, c.id)
	}
	return ids
}

func u32(v uint32) []byte { return binary.LittleEndian.AppendUint32(nil, v) }

// floatFrames returns lead silent, tone loud and tail silent mono frames.
func floatFrames(lead, tone, tail int) []byte {
	loud := u32(math.Float32bits(0.5))
	return slices.Concat(make([]byte, 4*lead), bytes.Repeat(loud, tone), make([]byte, 4*tail))
}

func TestTrimWAVChunks(t *testing.T) {
	t.Run("ancillary_chunks_are_kept_and_those_pointing_at_frames_are_not", func(t *testing.T) {
		format, data := wavParts(t, testkit.ToneWAV(400, 80, 400))
		in := riff(riffChunk{"LIST", []byte("INFOx")}, riffChunk{"fmt ", format}, riffChunk{"cue ", make([]byte, 4)},
			riffChunk{"smpl", make([]byte, 36)}, riffChunk{"data", data}, riffChunk{"bext", []byte("notes")})
		out := trim(t, "hit.wav", in)
		sameWAV(t, out, testkit.ToneWAV(40, 80, 40))
		chunks := riffChunks(t, out)
		if got, want := chunkIDs(chunks), []string{"LIST", "fmt ", "data", "bext"}; !slices.Equal(got, want) {
			t.Fatalf("chunks %q, want %q", got, want)
		}
		if string(chunks[0].body) != "INFOx" || string(chunks[3].body) != "notes" {
			t.Errorf("LIST %q and bext %q changed", chunks[0].body, chunks[3].body)
		}
	})

	t.Run("a_float_wav_keeps_its_fact_chunk_counting_the_frames_left", func(t *testing.T) {
		format, _ := wavParts(t, testkit.PCMWAV(3, 8000, 1, 32, nil))
		in := riff(riffChunk{"fmt ", format}, riffChunk{"fact", append(u32(880), "more"...)}, riffChunk{"data", floatFrames(400, 80, 400)})
		before := bytes.Clone(in)
		out, err := audio.Trimmer{}.Trim("hit.wav", in, 0)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(in, before) {
			t.Error("the input was written to")
		}
		want := riff(riffChunk{"fmt ", format}, riffChunk{"fact", append(u32(160), "more"...)}, riffChunk{"data", floatFrames(40, 80, 40)})
		if !bytes.Equal(out, want) {
			t.Errorf("chunks %q, want fmt, fact with 160 frames, data", riffChunks(t, out))
		}
	})

	t.Run("a_missing_last_pad_byte_and_bytes_after_the_riff_are_accepted", func(t *testing.T) {
		clip := func(lead, tone, tail int) []byte {
			return testkit.PCMWAV(1, 8000, 1, 8, slices.Concat(bytes.Repeat([]byte{128}, lead), bytes.Repeat([]byte{228}, tone), bytes.Repeat([]byte{128}, tail)))
		}
		unpadded := clip(400, 81, 400)
		unpadded = unpadded[:len(unpadded)-1]
		binary.LittleEndian.PutUint32(unpadded[4:], uint32(len(unpadded)-8))
		sameWAV(t, trim(t, "hit.wav", unpadded), clip(40, 81, 40))
		sameWAV(t, trim(t, "hit.wav", append(clip(400, 81, 400), "junk"...)), clip(40, 81, 40))
	})
}

func TestTrimMalformedWAV(t *testing.T) {
	good := testkit.ToneWAV(400, 80, 400) // fmt at 12, its body at 20; data at 36, its body at 44
	format, data := wavParts(t, good)
	with := func(at int, v uint32) []byte {
		b := bytes.Clone(good)
		binary.LittleEndian.PutUint32(b[at:], v)
		return b
	}
	badAlign := bytes.Clone(format)
	badAlign[12] = 3
	noChannels := bytes.Clone(format)
	noChannels[2], noChannels[12] = 0, 0
	for _, c := range []struct {
		name string
		in   []byte
		want string
	}{
		{"a_file_cut_short", good[:len(good)-100], "riff"},
		{"a_riff_smaller_than_its_header", with(4, 2), "riff"},
		{"a_data_chunk_past_the_riff", with(40, uint32(len(data)+2)), `"data"`},
		{"a_data_chunk_of_unknown_size", with(40, 0xffffffff), `"data"`},
		{"a_fmt_chunk_past_the_riff", with(16, 1<<20), `"fmt "`},
		{"a_short_fmt_chunk", riff(riffChunk{"fmt ", format[:14]}, riffChunk{"data", data}), "fmt chunk"},
		{"a_short_fact_chunk", riff(riffChunk{"fmt ", format}, riffChunk{"fact", []byte{1, 2}}, riffChunk{"data", data}), "fact chunk"},
		{"half_a_chunk_header", func() []byte {
			b := append(bytes.Clone(good), "LIST"...)
			binary.LittleEndian.PutUint32(b[4:], uint32(len(b)-8))
			return b
		}(), "chunk should start"},
		{"half_a_frame", riff(riffChunk{"fmt ", format}, riffChunk{"data", data[:len(data)-1]}), "whole 2-byte frames"},
		{"a_frame_size_that_is_not_its_samples", riff(riffChunk{"fmt ", badAlign}, riffChunk{"data", data}), "3-byte frames"},
		{"no_channels", riff(riffChunk{"fmt ", noChannels}, riffChunk{"data", data}), "0 channels"},
		{"no_data_chunk", riff(riffChunk{"fmt ", format}), "no data chunk"},
	} {
		t.Run(c.name+"_is_refused", func(t *testing.T) {
			out, err := audio.Trimmer{}.Trim("hit.wav", c.in, 0)
			if err == nil || !strings.Contains(err.Error(), c.want) || !strings.Contains(err.Error(), "hit.wav") {
				t.Errorf("%d bytes, error %v, want one naming hit.wav and %s", len(out), err, c.want)
			}
		})
	}
}

// TestTrimFFmpegInput runs a stand-in for ffmpeg that records its arguments
// and fails.
func TestTrimFFmpegInput(t *testing.T) {
	for _, ext := range []string{".flac", ".mp3", ".ogg"} {
		t.Run(ext[1:]+"_is_read_by_its_own_demuxer_from_local_files_only", func(t *testing.T) {
			dir := t.TempDir()
			log, bin := filepath.Join(dir, "args"), filepath.Join(dir, "ffmpeg")
			script := fmt.Sprintf("#!/bin/sh\nprintf '%%s\\n' \"$@\" > '%s'\nexit 1\n", log)
			if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
				t.Fatal(err)
			}
			if _, err := (audio.Trimmer{FFmpeg: bin}).Trim("hit"+ext, []byte("audio"), 0); err == nil {
				t.Fatal("no error from an ffmpeg that fails")
			}
			said, err := os.ReadFile(log)
			if err != nil {
				t.Fatal(err)
			}
			args := strings.Fields(string(said))
			input := args[:max(slices.Index(args, "-i"), 0)]
			for _, want := range [][2]string{{"-f", ext[1:]}, {"-protocol_whitelist", "file,pipe"}} {
				if i := slices.Index(input, want[0]); i < 0 || i+1 >= len(input) || input[i+1] != want[1] {
					t.Errorf("before -i: %q, want %q", input, want)
				}
			}
		})
	}
}

func needFFmpeg(t *testing.T) string {
	t.Helper()
	bin, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("no ffmpeg on PATH")
	}
	return bin
}

func TestTrimDisguised(t *testing.T) {
	needFFmpeg(t)
	other := filepath.Join(t.TempDir(), "other.wav")
	if err := os.WriteFile(other, testkit.ToneWAV(400, 800, 400), 0o644); err != nil {
		t.Fatal(err)
	}
	for name, data := range map[string][]byte{
		"a_wav":         testkit.ToneWAV(400, 800, 400),
		"an_hls_list":   []byte("#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\n" + other + "\n#EXT-X-ENDLIST\n"),
		"a_concat_list": []byte("ffconcat version 1.0\nfile '" + other + "'\n"),
		"an_empty_file": nil,
	} {
		for _, ext := range []string{".flac", ".mp3", ".ogg"} {
			t.Run(name+"_named_"+ext[1:]+"_is_refused", func(t *testing.T) {
				if out, err := (audio.Trimmer{FFmpeg: "ffmpeg"}).Trim("hit"+ext, data, 0); err == nil {
					t.Errorf("%d bytes and no error", len(out))
				}
			})
		}
	}
}

// encode returns the wav src encoded by ffmpeg as ext with args.
func encode(t *testing.T, bin, ext string, src []byte, args ...string) []byte {
	t.Helper()
	dir := t.TempDir()
	in, out := filepath.Join(dir, "src.wav"), filepath.Join(dir, "clip"+ext)
	if err := os.WriteFile(in, src, 0o644); err != nil {
		t.Fatal(err)
	}
	ffmpeg(t, bin, append(append([]string{"-i", in}, args...), out)...)
	data, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

// samples returns the interleaved samples of the ext file data, as floats.
func samples(t *testing.T, bin, ext string, data []byte) []float64 {
	t.Helper()
	in := filepath.Join(t.TempDir(), "in"+ext)
	if err := os.WriteFile(in, data, 0o644); err != nil {
		t.Fatal(err)
	}
	raw := ffmpeg(t, bin, "-i", in, "-f", "f32le", "-")
	out := make([]float64, len(raw)/4)
	for i := range out {
		out[i] = float64(math.Float32frombits(binary.LittleEndian.Uint32(raw[4*i:])))
	}
	return out
}

// the -50 dB limit is 26527.1 of a 24-bit sample's 8388608: 26530 is above
// it and 26520 is not, and in 16 bits both are the same silent 103.
func TestTrimFLACThreshold(t *testing.T) {
	bin := needFFmpeg(t)
	for _, channels := range []int{1, 2} {
		t.Run(fmt.Sprintf("the_threshold_and_5_ms_are_exact_in_24_bits_with_%d_channels", channels), func(t *testing.T) {
			const frames, first, last, pad = 4000, 1000, 2500, 40
			s := make([]int32, frames*channels)
			for i := range s {
				s[i] = 26520
			}
			// each edge is loud in one channel only.
			s[first*channels] = 26530
			s[last*channels+channels-1] = -26530
			var pcm []byte
			for _, v := range s {
				pcm = append(pcm, byte(v), byte(v>>8), byte(v>>16))
			}
			in := encode(t, bin, ".flac", testkit.PCMWAV(1, 8000, channels, 24, pcm), "-c:a", "flac")
			got := samples(t, bin, ".flac", trim(t, "hit.flac", in))
			var want []float64
			for _, v := range s[(first-pad)*channels : (last+pad+1)*channels] {
				want = append(want, float64(v)/(1<<23))
			}
			if !slices.Equal(got, want) {
				t.Errorf("%d samples, want the %d from 5 ms before the first loud one to 5 ms after the last", len(got), len(want))
			}
		})
	}
}

// TestTrimCompressed trims 0.5 s of a 0.5 sine between 1 s of -60 dB hum on
// each side, in each format, mono and stereo.
func TestTrimCompressed(t *testing.T) {
	bin := needFFmpeg(t)
	const rate = 48000 // opus' own, so no clip is resampled
	clip := func(channels int, hum, tone float64) []byte {
		var pcm []byte
		for i := range rate * 5 / 2 {
			level := hum
			if i >= rate && i < rate*3/2 {
				level = tone
			}
			v := int16(math.Round(32767 * level * math.Sin(2*math.Pi*440*float64(i)/rate)))
			for range channels {
				pcm = binary.LittleEndian.AppendUint16(pcm, uint16(v))
			}
		}
		return testkit.PCMWAV(1, rate, channels, 16, pcm)
	}
	for _, c := range []struct {
		name, ext string
		channels  int
		args      []string
	}{
		{"flac_mono", ".flac", 1, []string{"-c:a", "flac"}},
		{"flac_stereo", ".flac", 2, []string{"-c:a", "flac"}},
		{"mp3_mono", ".mp3", 1, []string{"-c:a", "libmp3lame", "-q:a", "2"}},
		{"mp3_stereo", ".mp3", 2, []string{"-c:a", "libmp3lame", "-q:a", "2"}},
		{"ogg_opus_mono", ".ogg", 1, []string{"-c:a", "libopus", "-b:a", "128k"}},
		{"ogg_vorbis_stereo", ".ogg", 2, []string{"-c:a", "vorbis", "-strict", "-2", "-q:a", "6"}},
	} {
		t.Run(c.name+"_keeps_the_tone_and_5_ms_around_it", func(t *testing.T) {
			t.Parallel()
			out := trim(t, "hit"+c.ext, encode(t, bin, c.ext, clip(c.channels, 0.001, 0.5), c.args...))
			got := samples(t, bin, c.ext, out)
			frames := len(got) / c.channels
			// the tone's own edges: where it passes half its height.
			first, last := frames, -1
			var power float64
			for i, v := range got {
				if math.Abs(v) > 0.25 {
					first, last = min(first, i/c.channels), max(last, i/c.channels)
				}
				power += v * v
			}
			ms := func(n int) float64 { return float64(n) * 1000 / rate }
			t.Logf("%.1f ms before the tone, %.1f ms of it, %.1f ms after", ms(first), ms(last-first), ms(frames-1-last))
			if d := ms(last - first); d < 495 || d > 505 {
				t.Errorf("%.1f ms of tone, want 500", d)
			}
			// a 0.5 sine's power is 0.125 a sample.
			if p := power / float64(rate/2*c.channels); p < 0.11 || p > 0.14 {
				t.Errorf("the tone's power is %.3f, want 0.125", p)
			}
			// a lossy codec smears an edge over a part of a block.
			for side, n := range map[string]int{"before": first, "after": frames - 1 - last} {
				if d := ms(n); d < 4.5 || d > 40 {
					t.Errorf("%.1f ms %s the tone, want 5 and at most a codec's smear", d, side)
				}
			}
		})
		t.Run(c.name+"_with_nothing_above_the_threshold_is_unchanged", func(t *testing.T) {
			t.Parallel()
			in := encode(t, bin, c.ext, clip(c.channels, 0.001, 0.001), c.args...)
			if out := trim(t, "quiet"+c.ext, in); !bytes.Equal(out, in) {
				t.Errorf("%d bytes, want the %d of the input", len(out), len(in))
			}
		})
	}
}
