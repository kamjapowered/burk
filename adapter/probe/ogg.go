package probe

import (
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"time"
)

// oggPageHeader is the fixed part of an ogg page's header, before its
// lacing values.
const oggPageHeader = 27

// oggLength reads an ogg vorbis or opus stream's length: the granule
// position of its last page, in samples, over its rate. opus counts at
// 48 kHz whatever its input rate, and its first pre-skip samples are
// priming, not sound. the first page says which codec and rate; the walk to
// the last reads each page's header and skips its body, a seek when r can.
func oggLength(r io.Reader) (time.Duration, error) {
	first, body, err := oggPage(r)
	if err != nil {
		return 0, err
	}
	if first == nil {
		return 0, errors.New("no ogg page")
	}
	serial := binary.LittleEndian.Uint32(first[14:18])
	rate, preSkip, err := oggCodec(body)
	if err != nil {
		return 0, err
	}
	last := int64(-1)
	for {
		h, err := oggPageSkip(r)
		if err != nil {
			return 0, err
		}
		if h == nil {
			break
		}
		if binary.LittleEndian.Uint32(h[14:18]) != serial {
			continue
		}
		if g := int64(binary.LittleEndian.Uint64(h[6:14])); g >= 0 {
			last = g
		}
	}
	samples := last - preSkip
	if last <= 0 || samples <= 0 {
		return 0, errors.New("no audio page after the headers")
	}
	return length(float64(samples), float64(rate))
}

// oggCodec reads the rate and the pre-skip from a stream's first packet:
// vorbis's identification header or opus's OpusHead.
func oggCodec(packet []byte) (rate, preSkip int64, err error) {
	switch {
	case bytes.HasPrefix(packet, []byte("\x01vorbis")) && len(packet) >= 16:
		rate = int64(binary.LittleEndian.Uint32(packet[12:16]))
	case bytes.HasPrefix(packet, []byte("OpusHead")) && len(packet) >= 12:
		rate, preSkip = 48000, int64(binary.LittleEndian.Uint16(packet[10:12]))
	default:
		return 0, 0, errors.New("the first ogg packet is neither vorbis nor opus")
	}
	if rate == 0 {
		return 0, 0, errors.New("a sample rate of 0")
	}
	return rate, preSkip, nil
}

// oggPage reads the next page whole: its header and its body. a nil
// header is the end of the stream.
func oggPage(r io.Reader) (header, body []byte, err error) {
	h, n, err := oggHeader(r)
	if h == nil || err != nil {
		return nil, nil, err
	}
	body = make([]byte, n)
	if err := readFull(r, body); err != nil {
		return nil, nil, err
	}
	return h, body, nil
}

// oggPageSkip reads the next page's header and skips its body. a nil header
// is the end of the stream.
func oggPageSkip(r io.Reader) (header []byte, err error) {
	h, n, err := oggHeader(r)
	if h == nil || err != nil {
		return nil, err
	}
	return h, skip(r, n)
}

// oggHeader reads a page's header up to its lacing values, and returns it
// with its body's length. a nil header is the end of the stream, met where
// a page would start.
func oggHeader(r io.Reader) ([]byte, int64, error) {
	h := make([]byte, oggPageHeader)
	if _, err := io.ReadFull(r, h); err != nil {
		if errors.Is(err, io.EOF) {
			return nil, 0, nil
		}
		return nil, 0, errTruncated
	}
	if string(h[0:4]) != "OggS" {
		return nil, 0, errors.New("no ogg page where one should start")
	}
	lacing := make([]byte, h[26])
	if err := readFull(r, lacing); err != nil {
		return nil, 0, err
	}
	var n int64
	for _, l := range lacing {
		n += int64(l)
	}
	return h, n, nil
}
