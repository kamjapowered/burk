package probe

import (
	"encoding/binary"
	"errors"
	"io"
	"time"
)

// mp3Window bounds how far past an id3v2 tag the first frame is looked for.
const mp3Window = 64 << 10

// mp3Length reads an mp3's length: from the frame count of a Xing, Info or
// VBRI header in its first frame, else from the first frame's bitrate and
// the bytes from it to the end, less an id3v1 tag, as a cbr stream's. the
// text of an id3v2 tag in front is read, then the id3v1 tag fills what it
// left out. an id3v2 header whose size cannot be right is not trusted: the
// first frame is then looked for from the header on.
func mp3Length(r io.Reader, size int64, tags textTags) (time.Duration, error) {
	buf := make([]byte, mp3Window)
	n, err := io.ReadFull(r, buf[:10])
	if err != nil && n == 0 {
		return 0, errTruncated
	}
	start := int64(0)
	if n == 10 && string(buf[:3]) == "ID3" {
		if tag, err := id3Size(buf[:10]); err == nil && 10+tag <= size {
			if err := skip(r, tag-id3v2Tags(r, buf[:10], tag, tags)); err != nil {
				return 0, err
			}
			start, n = 10+tag, 0
		}
	}
	k, err := io.ReadFull(r, buf[n:])
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return 0, err
	}
	buf = buf[:n+k]
	at, f, ok := firstFrame(buf)
	if !ok {
		return 0, errors.New("no mpeg layer iii frame")
	}
	// the frame count is taken first: reading the end's tag moves r.
	frames := vbrFrames(buf[at:], f)
	audio := size - start - int64(at)
	if id3v1Tags(r, tags) {
		audio -= id3v1Size
	}
	if frames > 0 {
		return length(float64(frames)*float64(f.samples), float64(f.rate))
	}
	return length(float64(audio)*8, float64(f.bitrate))
}

// mp3Frame is what a layer iii frame header says.
type mp3Frame struct {
	mpeg1   bool
	mono    bool
	bitrate int // bits per second
	rate    int // samples per second
	samples int // per frame
	length  int // bytes, header included
}

var (
	mp3Bitrates1 = [15]int{0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320}
	mp3Bitrates2 = [15]int{0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160}
	mp3Rates     = [3]int{44100, 48000, 32000}
)

// mp3Header reads the 4-byte frame header h: ok is false when h is not a
// layer iii frame header.
func mp3Header(h []byte) (mp3Frame, bool) {
	if len(h) < 4 || h[0] != 0xff || h[1]&0xe0 != 0xe0 {
		return mp3Frame{}, false
	}
	version, layer := h[1]>>3&3, h[1]>>1&3
	bi, ri, pad := int(h[2]>>4), int(h[2]>>2&3), int(h[2]>>1&1)
	if version == 1 || layer != 1 || bi == 0 || bi == 15 || ri == 3 {
		return mp3Frame{}, false
	}
	f := mp3Frame{mpeg1: version == 3, mono: h[3]>>6 == 3, rate: mp3Rates[ri]}
	if f.mpeg1 {
		f.bitrate, f.samples = mp3Bitrates1[bi]*1000, 1152
		f.length = 144*f.bitrate/f.rate + pad
		return f, true
	}
	f.rate >>= 1 // mpeg 2
	if version == 0 {
		f.rate >>= 1 // mpeg 2.5
	}
	f.bitrate, f.samples = mp3Bitrates2[bi]*1000, 576
	f.length = 72*f.bitrate/f.rate + pad
	return f, true
}

// firstFrame finds the first frame header in buf that another follows, or
// that runs past buf, so a stray 0xff in junk is not taken for one.
func firstFrame(buf []byte) (int, mp3Frame, bool) {
	for i := 0; i+4 <= len(buf); i++ {
		f, ok := mp3Header(buf[i:])
		if !ok {
			continue
		}
		next := i + f.length
		if next+4 > len(buf) {
			return i, f, true
		}
		if g, ok := mp3Header(buf[next:]); ok && g.rate == f.rate {
			return i, f, true
		}
	}
	return 0, mp3Frame{}, false
}

// vbrFrames reads the count of audio frames from a Xing, Info or VBRI header
// in frame, the first frame's bytes; 0 when it has none.
func vbrFrames(frame []byte, f mp3Frame) int64 {
	side := 9
	switch {
	case f.mpeg1 && !f.mono:
		side = 32
	case f.mpeg1 || !f.mono:
		side = 17
	}
	if x := frame[min(4+side, len(frame)):]; len(x) >= 12 && (string(x[:4]) == "Xing" || string(x[:4]) == "Info") {
		if binary.BigEndian.Uint32(x[4:8])&1 != 0 {
			return int64(binary.BigEndian.Uint32(x[8:12]))
		}
		return 0
	}
	if v := frame[min(4+32, len(frame)):]; len(v) >= 18 && string(v[:4]) == "VBRI" {
		return int64(binary.BigEndian.Uint32(v[14:18]))
	}
	return 0
}
