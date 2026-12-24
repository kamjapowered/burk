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
// priming, not sound. the first page says which codec and rate, the second
// packet holds the tags; the walk to the last reads each page's header and
// skips its body, a seek when r can.
func oggLength(r io.Reader, tags textTags) (time.Duration, error) {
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
	last, err := oggComments(r, serial, tags)
	if err != nil {
		return 0, err
	}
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

// oggComments reads the stream's second packet, which may span pages, for its
// tags. it returns the last granule position of the pages it read, -1 for
// none.
func oggComments(r io.Reader, serial uint32, tags textTags) (int64, error) {
	var packet []byte
	last := int64(-1)
	for done := false; !done; {
		h, lacing, n, err := oggHeader(r)
		if err != nil {
			return 0, err
		}
		if h == nil {
			break
		}
		if binary.LittleEndian.Uint32(h[14:18]) != serial {
			if err := skip(r, n); err != nil {
				return 0, err
			}
			continue
		}
		body := make([]byte, n)
		if err := readFull(r, body); err != nil {
			return 0, err
		}
		if g := int64(binary.LittleEndian.Uint64(h[6:14])); g >= 0 {
			last = g
		}
		for _, l := range lacing {
			if len(packet) < maxBlock {
				packet = append(packet, body[:l]...)
			}
			body = body[l:]
			if l < 255 {
				done = true
				break
			}
		}
	}
	for _, magic := range []string{"\x03vorbis", "OpusTags"} {
		if list, ok := bytes.CutPrefix(packet, []byte(magic)); ok {
			vorbisTags(list, tags)
		}
	}
	return last, nil
}

// oggPage reads the next page whole: its header and its body. a nil
// header is the end of the stream.
func oggPage(r io.Reader) (header, body []byte, err error) {
	h, _, n, err := oggHeader(r)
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
	h, _, n, err := oggHeader(r)
	if h == nil || err != nil {
		return nil, err
	}
	return h, skip(r, n)
}

// oggHeader reads a page's header up to its lacing values, and returns it
// with them and its body's length. a nil header is the end of the stream, met
// where a page would start.
func oggHeader(r io.Reader) (header, lacing []byte, size int64, err error) {
	h := make([]byte, oggPageHeader)
	if _, err := io.ReadFull(r, h); err != nil {
		if errors.Is(err, io.EOF) {
			return nil, nil, 0, nil
		}
		return nil, nil, 0, errTruncated
	}
	if string(h[0:4]) != "OggS" {
		return nil, nil, 0, errors.New("no ogg page where one should start")
	}
	lacing = make([]byte, h[26])
	if err := readFull(r, lacing); err != nil {
		return nil, nil, 0, err
	}
	var n int64
	for _, l := range lacing {
		n += int64(l)
	}
	return h, lacing, n, nil
}
