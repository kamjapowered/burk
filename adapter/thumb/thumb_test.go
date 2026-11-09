package thumb_test

import (
	"bytes"
	"errors"
	"fmt"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"burk/adapter/thumb"
	"burk/domain/model"
	"burk/testkit"
)

// opener hands Thumb the bytes data, counting each call.
type opener struct {
	data  []byte
	calls atomic.Int64
	delay time.Duration // before each open returns, so thumbs at once overlap
}

func (o *opener) open() (io.ReadCloser, error) {
	o.calls.Add(1)
	time.Sleep(o.delay)
	return io.NopCloser(bytes.NewReader(o.data)), nil
}

// noOpen fails the test when Thumb reads the source.
func noOpen(t *testing.T) func() (io.ReadCloser, error) {
	return func() (io.ReadCloser, error) {
		t.Errorf("Thumb opened the source: a kept thumbnail must be served without it")
		return nil, errors.New("must not open")
	}
}

// decode decodes a png thumbnail, failing the test when it is not one.
func decode(t *testing.T, data []byte) image.Image {
	t.Helper()
	if !bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")) {
		t.Fatalf("the thumbnail is not a png: % x", data[:min(len(data), 8)])
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("decode the thumbnail: %v", err)
	}
	return img
}

// entries lists the names in dir; none when it does not exist.
func entries(t *testing.T, dir string) []string {
	t.Helper()
	des, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, d := range des {
		names = append(names, d.Name())
	}
	sort.Strings(names)
	return names
}

// TestThumbScales is the brief's thumbnail: an image larger than 256 px is
// scaled to fit 256, its aspect kept, no side over it, as a png.
func TestThumbScales(t *testing.T) {
	cases := []struct {
		name         string
		file         string
		data         []byte
		wantW, wantH int
	}{
		{"a_wide_png_gets_256_across", "wide.png", testkit.PNG(t, 512, 384), 256, 192},
		{"a_tall_png_gets_256_down", "tall.png", testkit.PNG(t, 384, 512), 192, 256},
		{"a_square_just_over_256", "edge.png", testkit.PNG(t, 257, 257), 256, 256},
		{"a_non_integer_factor", "odd.png", testkit.PNG(t, 300, 300), 256, 256},
		{"the_shorter_side_is_rounded", "strip.png", testkit.PNG(t, 1000, 10), 256, 3},
		{"the_shorter_side_is_at_least_1", "line.png", testkit.PNG(t, 2000, 1), 256, 1},
		{"a_jpg_becomes_a_png", "photo.jpg", testkit.JPEG(t, 600, 400), 256, 171},
		{"a_gif_becomes_a_png", "anim.gif", testkit.GIF(t, 300, 600), 128, 256},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			o := &opener{data: c.data}
			got, err := thumb.New(t.TempDir()).Thumb("0badf00d-1", c.file, o.open)
			if err != nil {
				t.Fatalf("Thumb: %v", err)
			}
			b := decode(t, got).Bounds()
			if b.Dx() != c.wantW || b.Dy() != c.wantH {
				t.Errorf("thumbnail %d×%d, want %d×%d", b.Dx(), b.Dy(), c.wantW, c.wantH)
			}
			if b.Dx() > model.ThumbSide || b.Dy() > model.ThumbSide {
				t.Errorf("thumbnail %d×%d has a side over %d", b.Dx(), b.Dy(), model.ThumbSide)
			}
		})
	}
}

// pixelArt is a w×h image whose every pixel differs from its neighbours,
// some of them fully transparent: what nearest-neighbour keeps exactly and
// any blur would mix.
func pixelArt(w, h int) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			c := color.NRGBA{R: byte(x * 7), G: byte(y*31 + x), B: byte(x ^ y*13), A: 0xff}
			if (x+y)%5 == 0 {
				c = color.NRGBA{}
			}
			img.SetNRGBA(x, y, c)
		}
	}
	return img
}

// TestThumbNearestNeighbour: each pixel of the thumbnail is exactly one
// pixel of the source, the one at its centre's nearest, never a blend.
func TestThumbNearestNeighbour(t *testing.T) {
	cases := []struct {
		name         string
		sw, sh       int
		wantW, wantH int
	}{
		{"halved", 512, 6, 256, 3},
		{"by_three_quarters", 384, 384, 256, 256},
		{"tall_by_a_non_integer_factor", 100, 300, 85, 256},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			src := pixelArt(c.sw, c.sh)
			var buf bytes.Buffer
			if err := png.Encode(&buf, src); err != nil {
				t.Fatal(err)
			}
			o := &opener{data: buf.Bytes()}
			got, err := thumb.New(t.TempDir()).Thumb("0badf00d-2", "art.png", o.open)
			if err != nil {
				t.Fatalf("Thumb: %v", err)
			}
			img := decode(t, got)
			b := img.Bounds()
			if b.Dx() != c.wantW || b.Dy() != c.wantH {
				t.Fatalf("thumbnail %d×%d, want %d×%d", b.Dx(), b.Dy(), c.wantW, c.wantH)
			}
			wrong := 0
			for y := range c.wantH {
				for x := range c.wantW {
					sx, sy := (2*x+1)*c.sw/(2*c.wantW), (2*y+1)*c.sh/(2*c.wantH)
					want := color.RGBAModel.Convert(src.At(sx, sy))
					have := color.RGBAModel.Convert(img.At(b.Min.X+x, b.Min.Y+y))
					if have != want {
						if wrong < 5 {
							t.Errorf("pixel (%d, %d) is %v, want source pixel (%d, %d) %v", x, y, have, sx, sy, want)
						}
						wrong++
					}
				}
			}
			if wrong > 0 {
				t.Errorf("%d of %d pixels are not their source pixel", wrong, c.wantW*c.wantH)
			}
		})
	}
}

// TestThumbCache is the thumb cache: a thumbnail is a png file named after
// its key, and once kept it is served from disk without decoding the source
// again, by the same cache or another over the same folder.
func TestThumbCache(t *testing.T) {
	src := testkit.PNG(t, 512, 512)

	t.Run("a_thumbnail_is_kept_as_key.png_in_the_folder_made_for_it", func(t *testing.T) {
		dir := filepath.Join(t.TempDir(), "burk", "thumbs")
		o := &opener{data: src}
		got, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", o.open)
		if err != nil {
			t.Fatalf("Thumb: %v", err)
		}
		if names := entries(t, dir); len(names) != 1 || names[0] != "1a2b3c4d-4096.png" {
			t.Fatalf("the thumb folder holds %q, want only 1a2b3c4d-4096.png: no temp file left", names)
		}
		kept, err := os.ReadFile(filepath.Join(dir, "1a2b3c4d-4096.png"))
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(kept, got) {
			t.Errorf("the kept file holds %d bytes, not the %d Thumb returned", len(kept), len(got))
		}
	})

	t.Run("a_kept_thumbnail_is_served_without_decoding_the_source_again", func(t *testing.T) {
		dir := t.TempDir()
		o := &opener{data: src}
		c := thumb.New(dir)
		first, err := c.Thumb("1a2b3c4d-4096", "big.png", o.open)
		if err != nil {
			t.Fatalf("Thumb: %v", err)
		}
		if o.calls.Load() != 1 {
			t.Fatalf("the first thumb opened the source %d times, want once", o.calls.Load())
		}
		again, err := c.Thumb("1a2b3c4d-4096", "big.png", noOpen(t))
		if err != nil || !bytes.Equal(again, first) {
			t.Errorf("again: %d bytes, %v, want the first's %d", len(again), err, len(first))
		}
	})

	t.Run("another_cache_over_the_folder_serves_it_from_disk", func(t *testing.T) {
		dir := t.TempDir()
		o := &opener{data: src}
		first, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", o.open)
		if err != nil {
			t.Fatalf("Thumb: %v", err)
		}
		again, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", noOpen(t))
		if err != nil || !bytes.Equal(again, first) {
			t.Errorf("after a restart: %d bytes, %v, want the first's %d", len(again), err, len(first))
		}
	})

	t.Run("the_file_on_disk_is_what_is_served", func(t *testing.T) {
		dir := t.TempDir()
		o := &opener{data: src}
		if _, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", o.open); err != nil {
			t.Fatalf("Thumb: %v", err)
		}
		other := testkit.PNG(t, 3, 3)
		if err := os.WriteFile(filepath.Join(dir, "1a2b3c4d-4096.png"), other, 0o644); err != nil {
			t.Fatal(err)
		}
		got, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", noOpen(t))
		if err != nil || !bytes.Equal(got, other) {
			t.Errorf("served %d bytes, %v, want the %d on disk", len(got), err, len(other))
		}
	})

	t.Run("two_keys_are_two_thumbnails", func(t *testing.T) {
		dir := t.TempDir()
		o := &opener{data: src}
		c := thumb.New(dir)
		for _, key := range []string{"00000001-4096", "00000002-4096"} {
			if _, err := c.Thumb(key, "big.png", o.open); err != nil {
				t.Fatalf("Thumb %s: %v", key, err)
			}
		}
		if o.calls.Load() != 2 {
			t.Errorf("two keys opened the source %d times, want twice", o.calls.Load())
		}
		if names := entries(t, dir); fmt.Sprint(names) != "[00000001-4096.png 00000002-4096.png]" {
			t.Errorf("the thumb folder holds %q", names)
		}
	})
}

// TestThumbConcurrent: N first requests at once for one large image decode
// it once, and all get the same thumbnail.
func TestThumbConcurrent(t *testing.T) {
	const n = 16
	o := &opener{data: testkit.PNG(t, 512, 512), delay: 50 * time.Millisecond}
	c := thumb.New(t.TempDir())
	var wg sync.WaitGroup
	got := make([][]byte, n)
	errs := make([]error, n)
	start := make(chan struct{})
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			got[i], errs[i] = c.Thumb("1a2b3c4d-4096", "big.png", o.open)
		}()
	}
	close(start)
	wg.Wait()
	for i := range n {
		if errs[i] != nil {
			t.Fatalf("thumb %d: %v", i, errs[i])
		}
		if !bytes.Equal(got[i], got[0]) {
			t.Errorf("thumb %d differs from thumb 0", i)
		}
	}
	if calls := o.calls.Load(); calls != 1 {
		t.Errorf("%d thumbs at once opened the source %d times, want once", n, calls)
	}
}

// pngHeader is a png whose header declares w×h, its data one tiny broken
// IDAT: what DecodeConfig reads in full, and a decode would allocate w×h
// pixels for before failing.
func pngHeader(w, h uint32) []byte {
	var buf bytes.Buffer
	buf.WriteString("\x89PNG\r\n\x1a\n")
	chunk := func(typ string, data []byte) {
		var n [4]byte
		n[0], n[1], n[2], n[3] = byte(len(data)>>24), byte(len(data)>>16), byte(len(data)>>8), byte(len(data))
		buf.Write(n[:])
		body := append([]byte(typ), data...)
		buf.Write(body)
		sum := crc32IEEE(body)
		buf.Write([]byte{byte(sum >> 24), byte(sum >> 16), byte(sum >> 8), byte(sum)})
	}
	ihdr := []byte{
		byte(w >> 24), byte(w >> 16), byte(w >> 8), byte(w),
		byte(h >> 24), byte(h >> 16), byte(h >> 8), byte(h),
		8, 6, 0, 0, 0, // 8-bit rgba, deflate, no filter, no interlace
	}
	chunk("IHDR", ihdr)
	chunk("IDAT", []byte{0x78, 0x9c, 0x03, 0x00})
	chunk("IEND", nil)
	return buf.Bytes()
}

// TestThumbRefused: what cannot be decoded is model.ErrNoThumb, and the
// cache is left as it was: nothing half-written.
func TestThumbRefused(t *testing.T) {
	big := testkit.PNG(t, 512, 512)
	cases := []struct {
		name string
		file string
		data []byte
	}{
		{"bytes_that_are_no_image", "broken.png", []byte("not an image at all, only words")},
		{"an_empty_file", "empty.png", nil},
		{"a_valid_header_over_broken_data", "corrupt.png", append(append([]byte{}, big[:64]...), bytes.Repeat([]byte{0xa5}, 4096)...)},
		{"a_truncated_png", "short.png", big[:len(big)/2]},
		{"a_format_the_stdlib_cannot_decode", "door.webp", []byte("RIFF\x24\x00\x00\x00WEBPVP8 ")},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := t.TempDir()
			o := &opener{data: c.data}
			_, err := thumb.New(dir).Thumb("1a2b3c4d-4096", c.file, o.open)
			if !errors.Is(err, model.ErrNoThumb) {
				t.Errorf("Thumb: %v, want model.ErrNoThumb", err)
			}
			if names := entries(t, dir); len(names) != 0 {
				t.Errorf("the thumb folder holds %q after a failure, want nothing", names)
			}
		})
	}

	t.Run("a_source_that_fails_to_open_is_its_error_and_keeps_nothing", func(t *testing.T) {
		dir := t.TempDir()
		gone := errors.New("the pack changed")
		_, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", func() (io.ReadCloser, error) { return nil, gone })
		if !errors.Is(err, gone) {
			t.Errorf("Thumb: %v, want the open's error", err)
		}
		if names := entries(t, dir); len(names) != 0 {
			t.Errorf("the thumb folder holds %q, want nothing", names)
		}
	})

	t.Run("a_read_that_fails_midway_keeps_nothing", func(t *testing.T) {
		dir := t.TempDir()
		_, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "big.png", func() (io.ReadCloser, error) {
			return io.NopCloser(io.MultiReader(bytes.NewReader(big[:len(big)/2]), failing{})), nil
		})
		if err == nil {
			t.Errorf("Thumb of a read that failed midway: no error")
		}
		if names := entries(t, dir); len(names) != 0 {
			t.Errorf("the thumb folder holds %q, want nothing", names)
		}
	})

	t.Run("a_failure_is_not_kept:_the_next_try_decodes_again", func(t *testing.T) {
		dir := t.TempDir()
		c := thumb.New(dir)
		broken := &opener{data: []byte("garbage")}
		if _, err := c.Thumb("1a2b3c4d-4096", "big.png", broken.open); err == nil {
			t.Fatalf("Thumb of garbage: no error")
		}
		fixed := &opener{data: big}
		if _, err := c.Thumb("1a2b3c4d-4096", "big.png", fixed.open); err != nil || fixed.calls.Load() != 1 {
			t.Errorf("after a failure: %v, %d opens, want a thumbnail made from one", err, fixed.calls.Load())
		}
	})
}

// failing is a reader that fails.
type failing struct{}

func (failing) Read([]byte) (int, error) { return 0, errors.New("the disk went away") }

// TestThumbPixelCap: the decode is bounded. an image whose header declares
// more than thumb.MaxPixels is refused from its header, before a pixel is
// allocated.
func TestThumbPixelCap(t *testing.T) {
	t.Run("the_cap_is_64_megapixels", func(t *testing.T) {
		if thumb.MaxPixels != 64<<20 {
			t.Errorf("MaxPixels %d, want 64 << 20", thumb.MaxPixels)
		}
	})
	cases := []struct {
		name string
		w, h uint32
	}{
		{"50000_by_50000", 50000, 50000},
		{"just_over_the_cap", 8192, 8193},
		{"one_long_side", 1 << 30, 1},
	}
	for _, c := range cases {
		t.Run("a_header_of_"+c.name+"_is_refused_before_decoding", func(t *testing.T) {
			dir := t.TempDir()
			o := &opener{data: pngHeader(c.w, c.h)}
			var before, after runtimeMem
			before.read()
			_, err := thumb.New(dir).Thumb("1a2b3c4d-4096", "huge.png", o.open)
			after.read()
			if !errors.Is(err, model.ErrNoThumb) {
				t.Errorf("Thumb of a %d×%d header: %v, want model.ErrNoThumb", c.w, c.h, err)
			}
			if grew := after.total - before.total; grew > 32<<20 {
				t.Errorf("Thumb of a %d×%d header allocated %d MB: it decoded, want it refused by the header", c.w, c.h, grew>>20)
			}
			if names := entries(t, dir); len(names) != 0 {
				t.Errorf("the thumb folder holds %q, want nothing", names)
			}
		})
	}
}

// crc32IEEE is a png chunk's checksum.
func crc32IEEE(b []byte) uint32 { return crc32.ChecksumIEEE(b) }

// runtimeMem is how many bytes the process has allocated so far.
type runtimeMem struct{ total uint64 }

func (m *runtimeMem) read() {
	var s runtime.MemStats
	runtime.ReadMemStats(&s)
	m.total = s.TotalAlloc
}
