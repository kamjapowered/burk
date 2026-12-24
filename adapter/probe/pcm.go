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
// chunk's size, walking the chunks between them for their tags, and those
// after the data when r can seek past it.
func wavLength(r io.Reader, size int64, tags textTags) (time.Duration, error) {
	var head [12]byte
	if err := readFull(r, head[:]); err != nil {
		return 0, err
	}
	if string(head[0:4]) != "RIFF" || string(head[8:12]) != "WAVE" {
		return 0, errors.New("not a RIFF WAVE file")
	}
	at := int64(12)
	var byteRate uint32
	var dur time.Duration
	found := false
	for {
		var ch [8]byte
		if err := readFull(r, ch[:]); err != nil {
			if found {
				return dur, nil
			}
			return 0, fmt.Errorf("no data chunk: %w", err)
		}
		at += 8
		n := int64(binary.LittleEndian.Uint32(ch[4:]))
		// after the data a fmt chunk has nothing left to say: it is passed
		// over like any other, so a malformed one costs nothing.
		switch id := string(ch[0:4]); {
		case id == "fmt " && !found:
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
		case id == "data":
			if found {
				return dur, nil
			}
			if byteRate == 0 {
				return 0, errors.New("a data chunk before a fmt chunk with a byte rate")
			}
			// a stream writer leaves the size unset (0 or all ones): the
			// data then runs to the end of the file.
			toEnd := n == 0 || n == 0xffffffff || at+n > size
			if toEnd {
				n = size - at
			}
			d, err := length(float64(n), float64(byteRate))
			if err != nil {
				return 0, err
			}
			dur, found = d, true
			if _, seeks := r.(io.Seeker); !seeks || toEnd || skip(r, n+n%2) != nil {
				return dur, nil
			}
		default:
			if err := wavChunk(r, id, n, tags); err != nil {
				if found {
					return dur, nil
				}
				return 0, err
			}
		}
		at += n + n%2
	}
}

// flacLength reads a flac's length from its STREAMINFO block: its sample
// count over its sample rate, and its tags from the blocks after it. an id3v2
// tag in front is skipped.
func flacLength(r io.Reader, tags textTags) (time.Duration, error) {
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
	if block[0]&0x80 == 0 {
		flacTags(r, tags)
	}
	return length(float64(samples), float64(rate))
}

// flacTags walks the metadata blocks to the VORBIS_COMMENT one.
func flacTags(r io.Reader, tags textTags) {
	var h [4]byte
	for readFull(r, h[:]) == nil {
		n := int64(h[1])<<16 | int64(h[2])<<8 | int64(h[3])
		if h[0]&0x7f == 4 {
			body, err := io.ReadAll(io.LimitReader(r, min(n, maxBlock)))
			if err == nil {
				vorbisTags(body, tags)
			}
			return
		}
		if h[0]&0x80 != 0 || skip(r, n) != nil {
			return
		}
	}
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
