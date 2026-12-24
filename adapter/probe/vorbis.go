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
// overruns the list. the distinct values of a repeated name are joined.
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
	values := map[string][]string{}
	seen := map[[2]string]bool{}
	for range count {
		entry, ok := next()
		if !ok {
			break
		}
		name, value, found := strings.Cut(string(entry), "=")
		key := strings.ToLower(name)
		value = trimText(strings.ToValidUTF8(value, "�"))
		if found && vorbisKeys[key] && value != "" && !seen[[2]string{key, value}] {
			seen[[2]string{key, value}] = true
			values[key] = append(values[key], value)
		}
	}
	for key, v := range values {
		tags.set(key, strings.Join(v, ", "))
	}
}
