package probe

import (
	"bufio"
	"bytes"
	"strconv"
	"strings"
)

// maxStatement bounds the text of one statement read into memory. only an
// array's numbers and embedded media are longer.
const maxStatement = 32 << 10

// isASCIIFBX says whether br starts with the comment an ascii fbx opens with.
func isASCIIFBX(br *bufio.Reader) bool {
	head, _ := br.Peek(64)
	line, _, _ := bytes.Cut(bytes.TrimPrefix(head, []byte("\xef\xbb\xbf")), []byte("\n"))
	return bytes.HasPrefix(line, []byte(";")) && bytes.Contains(line, []byte("FBX"))
}

// asciiStatement is the text up to the next brace or line end, trimmed, and
// which of the three ended it. braces and ";" inside a string are text, and a
// comment is left out. the text is "" for one over maxStatement. it says false
// at the end of the file, so a statement cut short is never read.
func asciiStatement(br *bufio.Reader) (string, byte, bool) {
	var text []byte
	quoted, comment, long := false, false, false
	for {
		if _, err := br.Peek(1); err != nil {
			return "", 0, false
		}
		b, _ := br.Peek(br.Buffered())
		stops := "{}\";\n"
		switch {
		case comment:
			stops = "\n"
		case quoted:
			stops = "\"\n"
		}
		i := bytes.IndexAny(b, stops)
		n := i
		if i < 0 {
			n = len(b)
		}
		if !comment && !long {
			text = append(text, b[:n]...)
			long = len(text) > maxStatement
		}
		if i < 0 {
			br.Discard(n)
			continue
		}
		c := b[i]
		br.Discard(i + 1)
		switch c {
		case '"':
			quoted = !quoted
			text = append(text, c)
		case ';':
			comment = true
		default:
			if long {
				return "", c, true
			}
			return string(bytes.TrimSpace(text)), c, true
		}
	}
}

// asciiScene reads an ascii fbx to the end of its Objects. a record followed
// by "{" opens a block, which "}" closes.
func asciiScene(br *bufio.Reader) scene {
	var s scene
	var time span
	var open [3]string // the records of the outermost open blocks
	depth := 0
	// end takes the length of the animation read last, if any.
	end := func() {
		s.lasts(float64(time.stop-time.start), ticks)
		time = span{}
	}
	for {
		text, delim, ok := asciiStatement(br)
		if !ok {
			break
		}
		record, rest, _ := strings.Cut(text, ":")
		objects := depth > 0 && open[0] == "Objects"
		switch {
		case objects && depth == 1 && (record == "Geometry" || record == "Model" || record == "AnimationStack"):
			end()
			// an id, a name and a class; version 6 has no id.
			v := asciiValues(rest)
			if i := len(v) - 2; i >= 0 {
				s.add(fbxObject{record: record, name: objectName(v[i]), class: v[i+1]})
			}
		case objects && depth == 3 && open[1] == "AnimationStack" && open[2] == "Properties70" && record == "P":
			// name, type, label, flags, value
			if v := asciiValues(rest); len(v) == 5 {
				value, _ := strconv.ParseInt(v[4], 10, 64)
				time.set(v[0], value)
			}
		}
		if delim == '{' {
			if depth < len(open) {
				open[depth] = record
			}
			depth++
		} else if delim == '}' && depth > 0 {
			depth--
			if depth == 0 && open[0] == "Objects" {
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
