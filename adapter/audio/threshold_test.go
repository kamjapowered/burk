package audio_test

import (
	"bytes"
	"fmt"
	"testing"

	"burk/adapter/audio"
	"burk/testkit"
)

func TestSelectableTrimThreshold(t *testing.T) {
	in := testkit.RoomToneWAV()
	_, pcm := wavParts(t, in)
	for _, c := range []struct{ db, frames int }{
		{-50, 32000}, {-40, 24040}, {0, 24040}, {-36, 16040}, {-30, 8040},
	} {
		t.Run(fmt.Sprint(c.db), func(t *testing.T) {
			out, err := (audio.Trimmer{}).Trim("room.wav", bytes.Clone(in), c.db)
			if err != nil {
				t.Fatal(err)
			}
			sameWAV(t, out, testkit.PCMWAV(1, testkit.ToneRate, 1, 16, pcm[:2*c.frames]))
		})
	}
	// A clip that never exceeds the selected threshold stays intact.
	quiet := testkit.PCMWAV(1, testkit.ToneRate, 1, 16, pcm[48000:])
	if out, err := (audio.Trimmer{}).Trim("quiet.wav", quiet, -40); err != nil || !bytes.Equal(out, quiet) {
		t.Errorf("all silent at -40 dB: %d bytes, %v, want the original", len(out), err)
	}
}

func TestSelectableTrimThresholdFLAC(t *testing.T) {
	bin := needFFmpeg(t)
	in := encode(t, bin, ".flac", testkit.RoomToneWAV(), "-c:a", "flac")
	whole := samples(t, bin, ".flac", in)
	for _, c := range []struct{ db, frames int }{
		{-50, 32000}, {-40, 24040}, {0, 24040}, {-36, 16040}, {-30, 8040},
	} {
		t.Run(fmt.Sprint(c.db), func(t *testing.T) {
			out, err := (audio.Trimmer{FFmpeg: bin}).Trim("room.flac", in, c.db)
			if err != nil {
				t.Fatal(err)
			}
			got := samples(t, bin, ".flac", out)
			if len(got) != c.frames {
				t.Fatalf("%d frames, want %d at %d dB", len(got), c.frames, c.db)
			}
			for i, v := range got {
				if v != whole[i] {
					t.Fatalf("sample %d changed: %g, want %g", i, v, whole[i])
				}
			}
		})
	}
}

func TestInvalidTrimThreshold(t *testing.T) {
	for _, db := range []int{-60, -49, -35, -20, 1} {
		if _, err := (audio.Trimmer{}).Trim("room.wav", testkit.RoomToneWAV(), db); err == nil {
			t.Errorf("Trim accepted %d dB", db)
		}
	}
	bin := needFFmpeg(t)
	in := encode(t, bin, ".flac", testkit.RoomToneWAV(), "-c:a", "flac")
	if _, err := (audio.Trimmer{FFmpeg: bin}).Trim("room.flac", in, -35); err == nil {
		t.Error("ffmpeg trim accepted -35 dB")
	}
}
