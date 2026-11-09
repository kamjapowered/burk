package thumb_test

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"burk/adapter/thumb"
	"burk/domain/model"
	"burk/testkit"
)

// pngHeaderDepth is pngHeader of an rgba image depth bits a channel.
func pngHeaderDepth(w, h uint32, depth byte) []byte {
	b := pngHeader(w, h)
	b[8+8+8] = depth // the IHDR's bit depth, after the signature, length, type, width, height
	// the IHDR's crc covers its type and data
	sum := crc32IEEE(b[12 : 12+4+13])
	copy(b[12+4+13:], []byte{byte(sum >> 24), byte(sum >> 16), byte(sum >> 8), byte(sum)})
	return b
}

// TestThumbByteBudget: the cap is the decode's memory, pixels × the bytes a
// pixel of its colour model holds, within thumb.MaxBytes: a 16-bit image
// counts 8 bytes a pixel and is refused by its header at half the pixels.
func TestThumbByteBudget(t *testing.T) {
	t.Run("the_budget_is_256_MB", func(t *testing.T) {
		if thumb.MaxBytes != 256<<20 {
			t.Errorf("MaxBytes %d, want 256 << 20", thumb.MaxBytes)
		}
	})

	t.Run("a_16_bit_header_over_the_budget_is_refused_before_decoding", func(t *testing.T) {
		// 6000² is 36 MP: 144 MB at 8 bits, 288 MB at 16.
		dir := t.TempDir()
		o := &opener{data: pngHeaderDepth(6000, 6000, 16)}
		var before, after runtimeMem
		before.read()
		_, err := thumb.New(dir).Thumb("1a2b3c4d-16", "deep.png", o.open)
		after.read()
		if !errors.Is(err, model.ErrNoThumb) {
			t.Errorf("Thumb: %v, want model.ErrNoThumb", err)
		}
		if grew := after.total - before.total; grew > 32<<20 {
			t.Errorf("a 16-bit 6000² header allocated %d MB: it decoded, want it refused by the header", grew>>20)
		}
		if names := entries(t, dir); len(names) != 0 {
			t.Errorf("the thumb folder holds %q, want nothing", names)
		}
	})

	t.Run("the_same_size_at_8_bits_goes_on_to_the_decoder", func(t *testing.T) {
		// its data is broken, so the decode fails; what matters is that it
		// was tried: it allocated the image.
		o := &opener{data: pngHeaderDepth(6000, 6000, 8)}
		var before, after runtimeMem
		before.read()
		_, err := thumb.New(t.TempDir()).Thumb("1a2b3c4d-8", "flat.png", o.open)
		after.read()
		if !errors.Is(err, model.ErrNoThumb) {
			t.Errorf("Thumb: %v, want model.ErrNoThumb from the broken data", err)
		}
		if grew := after.total - before.total; grew < 100<<20 {
			t.Errorf("an 8-bit 6000² header allocated %d MB: it was refused, want it decoded within the budget", grew>>20)
		}
	})

	t.Run("a_small_16_bit_image_is_scaled", func(t *testing.T) {
		img := image.NewNRGBA64(image.Rect(0, 0, 512, 300))
		for i := range img.Pix {
			img.Pix[i] = byte(i)
		}
		img.SetNRGBA64(0, 0, color.NRGBA64{})
		var buf bytes.Buffer
		if err := png.Encode(&buf, img); err != nil {
			t.Fatal(err)
		}
		got, err := thumb.New(t.TempDir()).Thumb("1a2b3c4d-64", "deep.png", (&opener{data: buf.Bytes()}).open)
		if err != nil {
			t.Fatalf("Thumb: %v", err)
		}
		if b := decode(t, got).Bounds(); b.Dx() != 256 || b.Dy() != 150 {
			t.Errorf("thumbnail %d×%d, want 256×150", b.Dx(), b.Dy())
		}
	})
}

// TestThumbBadCachedFile: a kept file that is no png, empty or garbage, is
// made again and replaced, never served.
func TestThumbBadCachedFile(t *testing.T) {
	cases := []struct {
		name string
		data []byte
	}{
		{"an_empty_file", nil},
		{"garbage", []byte("not a png, a half-written something")},
		{"a_cut_signature", []byte("\x89PNG")},
	}
	for _, c := range cases {
		t.Run(c.name+"_is_made_again", func(t *testing.T) {
			dir := t.TempDir()
			file := filepath.Join(dir, "1a2b3c4d-4096.png")
			if err := os.WriteFile(file, c.data, 0o644); err != nil {
				t.Fatal(err)
			}
			o := &opener{data: testkit.PNG(t, 512, 512)}
			got, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", o.open)
			if err != nil {
				t.Fatalf("Thumb: %v", err)
			}
			if b := decode(t, got).Bounds(); b.Dx() != 256 || b.Dy() != 256 {
				t.Errorf("thumbnail %d×%d, want 256×256", b.Dx(), b.Dy())
			}
			if o.calls.Load() != 1 {
				t.Errorf("the source was opened %d times, want once: the bad file made again", o.calls.Load())
			}
			kept, err := os.ReadFile(file)
			if err != nil || !bytes.Equal(kept, got) {
				t.Errorf("the kept file is not the new thumbnail: %v", err)
			}
		})
	}
}
