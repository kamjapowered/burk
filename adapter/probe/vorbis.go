package probe

import (
	"encoding/binary"
	"strings"
)

// vorbisKeys are the comment names kept, lower-cased: each is its own key.
var vorbisKeys = map[string]bool{
	"title": true, "artist": true, "description": true, "category": true, "subcategory": true,
	"genre": true, "comment": true, "keywords": true, "notes": true,
}

// vorbisTags reads a vorbis comment list, ogg's or flac's: the vendor, a
// count, then NAME=value entries, each with its length, up to the first that
// overruns the list.
func vorbisTags(b []byte, tags textTags) {
	next := func() ([]byte, bool) {
		if len(b) < 4 {
			return nil, false
		}
		n := int64(binary.LittleEndian.Uint32(b))
		if n > int64(len(b)-4) {
			return nil, false
		}
		s := b[4 : 4+n]
		b = b[4+n:]
		return s, true
	}
	if _, ok := next(); !ok || len(b) < 4 {
		return
	}
	count := binary.LittleEndian.Uint32(b)
	b = b[4:]
	for range count {
		entry, ok := next()
		if !ok {
			return
		}
		name, value, found := strings.Cut(string(entry), "=")
		if key := strings.ToLower(name); found && vorbisKeys[key] {
			tags.set(key, strings.ToValidUTF8(value, "�"))
		}
	}
}
