package probe

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"time"
)

// wavLength reads a wav's length from its fmt chunk's byte rate and its data
// chunk's size, walking the chunks between them.
func wavLength(r io.Reader, size int64) (time.Duration, error) {
	var head [12]byte
	if err := readFull(r, head[:]); err != nil {
		return 0, err
	}
	if string(head[0:4]) != "RIFF" || string(head[8:12]) != "WAVE" {
		return 0, errors.New("not a RIFF WAVE file")
	}
	at := int64(12)
	var byteRate uint32
	for {
		var ch [8]byte
		if err := readFull(r, ch[:]); err != nil {
			return 0, fmt.Errorf("no data chunk: %w", err)
		}
		at += 8
		n := int64(binary.LittleEndian.Uint32(ch[4:]))
		switch string(ch[0:4]) {
		case "fmt ":
			if n < 16 {
				return 0, fmt.Errorf("a %d-byte fmt chunk", n)
			}
			var f [16]byte
			if err := readFull(r, f[:]); err != nil {
				return 0, err
			}
			byteRate = binary.LittleEndian.Uint32(f[8:12])
			if err := skip(r, n-16+n%2); err != nil {
				return 0, err
			}
		case "data":
			if byteRate == 0 {
				return 0, errors.New("a data chunk before a fmt chunk with a byte rate")
			}
			// a stream writer leaves the size unset (0 or all ones): the
			// data then runs to the end of the file.
			if n == 0 || n == 0xffffffff || at+n > size {
				n = size - at
			}
			return length(float64(n), float64(byteRate))
		default:
			if err := skip(r, n+n%2); err != nil {
				return 0, err
			}
		}
		at += n + n%2
	}
}

// flacLength reads a flac's length from its STREAMINFO block: its sample
// count over its sample rate. an id3v2 tag in front is skipped.
func flacLength(r io.Reader) (time.Duration, error) {
	var magic [4]byte
	if err := readFull(r, magic[:]); err != nil {
		return 0, err
	}
	if bytes.HasPrefix(magic[:], []byte("ID3")) {
		n, err := id3Rest(r, magic[:])
		if err != nil {
			return 0, err
		}
		if err := skip(r, n); err != nil {
			return 0, err
		}
		if err := readFull(r, magic[:]); err != nil {
			return 0, err
		}
	}
	if string(magic[:]) != "fLaC" {
		return 0, errors.New("no fLaC magic")
	}
	var block [4 + 34]byte
	if err := readFull(r, block[:]); err != nil {
		return 0, err
	}
	if block[0]&0x7f != 0 {
		return 0, errors.New("the first metadata block is not STREAMINFO")
	}
	packed := binary.BigEndian.Uint64(block[4+10:])
	rate := packed >> 44
	samples := packed & (1<<36 - 1)
	return length(float64(samples), float64(rate))
}

// id3Rest reads the rest of an id3v2 tag's 10-byte header, of which head
// holds the first bytes, and returns how many bytes of the tag follow it.
func id3Rest(r io.Reader, head []byte) (int64, error) {
	var h [10]byte
	copy(h[:], head)
	if err := readFull(r, h[len(head):]); err != nil {
		return 0, err
	}
	return id3Size(h[:])
}

// id3Size returns how many bytes an id3v2 tag holds after its 10-byte
// header h: its syncsafe size, and a footer when its flags say so.
func id3Size(h []byte) (int64, error) {
	var n int64
	for _, b := range h[6:10] {
		if b&0x80 != 0 {
			return 0, errors.New("an id3v2 tag whose size is not syncsafe")
		}
		n = n<<7 | int64(b)
	}
	if h[5]&0x10 != 0 {
		n += 10
	}
	return n, nil
}
