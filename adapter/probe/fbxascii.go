package probe

import (
	"bufio"
	"bytes"
	"errors"
	"strconv"
	"strings"
)

// isASCIIFBX says whether br starts with the comment an ascii fbx opens with.
func isASCIIFBX(br *bufio.Reader) bool {
	head, _ := br.Peek(64)
	line, _, _ := bytes.Cut(bytes.TrimPrefix(head, []byte("\xef\xbb\xbf")), []byte("\n"))
	return bytes.HasPrefix(line, []byte(";")) && bytes.Contains(line, []byte("FBX"))
}

// asciiLine is the next whole line, trimmed. it is "" for one longer than br's
// buffer, which only an array's numbers are. it says false at the end of the
// file, so a line cut short is never read.
func asciiLine(br *bufio.Reader) (string, bool) {
	line, err := br.ReadSlice('\n')
	long := false
	for errors.Is(err, bufio.ErrBufferFull) {
		long = true
		line, err = br.ReadSlice('\n')
	}
	if err != nil {
		return "", false
	}
	if long {
		return "", true
	}
	return string(bytes.TrimSpace(line)), true
}

// asciiScene reads the lines of an ascii fbx to the end of its Objects. a
// record opens a block with a line ending "{" and "}" on its own closes it.
func asciiScene(br *bufio.Reader) scene {
	var s scene
	var time span
	depth, objects := 0, false
	// end takes the length of the animation read last, if any.
	end := func() {
		s.lasts(float64(time.stop-time.start), ticks)
		time = span{}
	}
	for {
		line, ok := asciiLine(br)
		if !ok {
			break
		}
		record, rest, _ := strings.Cut(line, ":")
		switch {
		case depth == 0 && record == "Objects":
			objects = true
		case objects && depth == 1 && (record == "Geometry" || record == "Model" || record == "AnimationStack"):
			end()
			// an id, a name and a class; version 6 has no id.
			v := asciiValues(strings.TrimSuffix(rest, "{"))
			if i := len(v) - 2; i >= 0 {
				s.add(fbxObject{record: record, name: objectName(v[i]), class: v[i+1]})
			}
		case objects && record == "P":
			// name, type, label, flags, value
			if v := asciiValues(rest); len(v) == 5 {
				value, _ := strconv.ParseInt(v[4], 10, 64)
				time.set(v[0], value)
			}
		}
		if strings.HasSuffix(line, "{") {
			depth++
		} else if line == "}" {
			depth--
			if objects && depth == 0 {
				break
			}
		}
	}
	end()
	return s
}

// asciiValues splits a record's comma-separated values, unquoting strings,
// which may hold commas.
func asciiValues(s string) []string {
	var out []string
	for {
		s = strings.TrimSpace(s)
		var v string
		if quoted, ok := strings.CutPrefix(s, `"`); ok {
			v, s, _ = strings.Cut(quoted, `"`)
			_, s, ok = strings.Cut(s, ",")
			if !ok {
				return append(out, v)
			}
		} else {
			var more bool
			v, s, more = strings.Cut(s, ",")
			if !more {
				return append(out, strings.TrimSpace(v))
			}
		}
		out = append(out, strings.TrimSpace(v))
	}
}
