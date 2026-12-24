package probe

import (
	"bytes"
	"strings"
	"unicode/utf8"
)

// maxBlock bounds how much of one block of text is read into memory: a size
// in a corrupt header must not decide an allocation.
const maxBlock = 1 << 20

// textTags is the text a sound's tags hold, under model.Meta's keys.
type textTags map[string]string

// trimText is s without the space and nuls around it.
func trimText(s string) string { return strings.Trim(s, " \t\r\n\x00") }

// set keeps value under key, trimmed of space and nuls. an empty value is
// left out and the first value of a key stays, so a source read earlier wins.
func (t textTags) set(key, value string) {
	value = trimText(value)
	if value != "" && t[key] == "" {
		t[key] = value
	}
}

// cText is a nul-ended field of no declared encoding: utf-8 when it is
// valid as that, else iso-8859-1.
func cText(b []byte) string {
	if i := bytes.IndexByte(b, 0); i >= 0 {
		b = b[:i]
	}
	if utf8.Valid(b) {
		return string(b)
	}
	return latin1(b)
}

// latin1 decodes iso-8859-1, whose bytes are the code points themselves.
func latin1(b []byte) string {
	out := make([]rune, len(b))
	for i, c := range b {
		out[i] = rune(c)
	}
	return string(out)
}
