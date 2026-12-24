package probe

import (
	"bytes"
	"encoding/binary"
	"io"
	"strconv"
	"strings"
	"unicode/utf16"
)

// id3Keys are the id3v2 frames kept, by their ids: 2.2's have 3 letters.
var id3Keys = map[string]string{
	"TIT2": "title", "TPE1": "artist", "TCON": "genre", "COMM": "comment",
	"TT2": "title", "TP1": "artist", "TCO": "genre", "COM": "comment",
}

// id3v2Tags reads the frames of an id3v2.2, 2.3 or 2.4 tag from r, which
// stands after the tag's header h, up to padding or the first frame that
// overruns the tag's n bytes. it returns how many of them it read.
func id3v2Tags(r io.Reader, h []byte, n int64, tags textTags) int64 {
	version, flags := h[3], h[5]
	// 2.2's flag 0x40 is a compression that no spec defines.
	if version < 2 || version > 4 || version == 2 && flags&0x40 != 0 {
		return 0
	}
	c := &counted{r: r}
	frames := io.LimitReader(c, n)
	// before 2.4 the tag is unsynchronised as a whole, its frames' sizes
	// counting the bytes before that; in 2.4 each frame's body is by itself.
	if version != 4 && flags&0x80 != 0 {
		frames = &resync{r: frames}
	}
	if version != 2 && flags&0x40 != 0 && !skipExtendedHeader(frames, version) {
		return c.n
	}
	var f [10]byte
	head := f[:]
	if version == 2 {
		head = f[:6]
	}
	for readFull(frames, head) == nil && f[0] != 0 {
		var id string
		var size int64
		var format byte // the frame's format flags
		switch version {
		case 2:
			id, size = string(f[:3]), int64(f[3])<<16|int64(f[4])<<8|int64(f[5])
		case 3:
			id, size, format = string(f[:4]), int64(binary.BigEndian.Uint32(f[4:8])), f[9]
		case 4:
			id, format = string(f[:4]), f[9]
			for _, b := range f[4:8] {
				size = size<<7 | int64(b&0x7f)
			}
		}
		if size > n-c.n {
			break
		}
		unsynced := false
		if version == 4 {
			unsynced = flags&0x80 != 0 || format&0x02 != 0
			format &^= 0x02
		}
		key, ok := id3Keys[id]
		// a compressed, encrypted or otherwise transformed frame is passed over.
		if !ok || format != 0 || size > maxBlock {
			if skip(frames, size) != nil {
				break
			}
			continue
		}
		body := make([]byte, size)
		if readFull(frames, body) != nil {
			break
		}
		if unsynced {
			body = bytes.ReplaceAll(body, []byte{0xff, 0x00}, []byte{0xff})
		}
		id3Frame(key, body, tags)
	}
	return c.n
}

// skipExtendedHeader passes the header between a tag's header and its
// frames: its size counts itself in 2.4 and does not in 2.3.
func skipExtendedHeader(r io.Reader, version byte) bool {
	var b [4]byte
	if readFull(r, b[:]) != nil {
		return false
	}
	n := int64(binary.BigEndian.Uint32(b[:]))
	if version == 4 {
		n = int64(b[0])<<21 | int64(b[1])<<14 | int64(b[2])<<7 | int64(b[3]) - 4
	}
	return skip(r, n) == nil
}

// resync undoes unsynchronisation as it reads r: it drops the nul that
// follows each 0xff.
type resync struct {
	r  io.Reader
	ff bool // the last byte read was 0xff
}

func (u *resync) Read(p []byte) (int, error) {
	for {
		k, err := u.r.Read(p)
		kept := 0
		for _, b := range p[:k] {
			if !u.ff || b != 0 {
				p[kept] = b
				kept++
			}
			u.ff = b == 0xff
		}
		if kept > 0 || k == 0 || err != nil {
			return kept, err
		}
	}
}

// counted counts the bytes read from r.
type counted struct {
	r io.Reader
	n int64
}

func (c *counted) Read(p []byte) (int, error) {
	k, err := c.r.Read(p)
	c.n += int64(k)
	return k, err
}

// id3Frame keeps the text of a frame's body: its encoding, then for a
// comment a language and a short description, then the text.
func id3Frame(key string, body []byte, tags textTags) {
	if len(body) < 2 {
		return
	}
	enc, rest := body[0], body[1:]
	if key == "comment" {
		if len(rest) < 3 {
			return
		}
		desc, text := id3Split(enc, rest[3:])
		// itunes keeps playback settings in comments of its own.
		if strings.HasPrefix(id3Text(enc, desc), "iTun") {
			return
		}
		rest = text
	}
	first, _ := id3Split(enc, rest)
	value := id3Text(enc, first)
	if key == "genre" {
		value = genreName(value)
	}
	tags.set(key, value)
}

// id3Split cuts b at its first terminator: one nul, or two on a code unit
// boundary in utf-16.
func id3Split(enc byte, b []byte) (first, rest []byte) {
	if enc != 1 && enc != 2 {
		first, rest, _ = bytes.Cut(b, []byte{0})
		return first, rest
	}
	for i := 0; i+1 < len(b); i += 2 {
		if b[i] == 0 && b[i+1] == 0 {
			return b[:i], b[i+2:]
		}
	}
	return b, nil
}

// id3Text decodes b in a frame's encoding: iso-8859-1, utf-16 with a byte
// order mark, utf-16 big endian, or utf-8.
func id3Text(enc byte, b []byte) string {
	switch enc {
	case 0:
		return latin1(b)
	case 1, 2:
		var order binary.ByteOrder = binary.BigEndian
		if len(b) >= 2 && (b[0] == 0xff && b[1] == 0xfe || b[0] == 0xfe && b[1] == 0xff) {
			if b[0] == 0xff {
				order = binary.LittleEndian
			}
			b = b[2:]
		}
		units := make([]uint16, len(b)/2)
		for i := range units {
			units[i] = order.Uint16(b[2*i:])
		}
		return string(utf16.Decode(units))
	}
	return strings.ToValidUTF8(string(b), "�")
}

// id3v1Size is the length of the tag an mp3 may end with.
const id3v1Size = 128

// id3v1Tags fills what tags lacks from the tag at the end of r, and reports
// whether there is one. only a reader that seeks can reach it: a zip entry
// is not read whole for it.
func id3v1Tags(r io.Reader, tags textTags) bool {
	s, ok := r.(io.Seeker)
	if !ok {
		return false
	}
	var b [id3v1Size]byte
	if _, err := s.Seek(-id3v1Size, io.SeekEnd); err != nil || readFull(r, b[:]) != nil || string(b[:3]) != "TAG" {
		return false
	}
	tags.set("title", cText(b[3:33]))
	tags.set("artist", cText(b[33:63]))
	tags.set("comment", cText(b[97:127]))
	tags.set("genre", genre(int(b[127])))
	return true
}

// genreName resolves a TCON value that is a number of id3v1's list, "17" or
// "(17)", to its name.
func genreName(value string) string {
	n, err := strconv.Atoi(strings.TrimSuffix(strings.TrimPrefix(strings.Trim(value, "\x00 "), "("), ")"))
	if err != nil || genre(n) == "" {
		return value
	}
	return genre(n)
}
