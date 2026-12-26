package audio

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
)

const (
	// silence is -50 dB of full scale: a sample at or below it is silent.
	silence = 0.0031622777
	// paddingMS is how much is kept on each side of the sound, so that its
	// attack and decay are not clipped.
	paddingMS = 5
)

// the wav format tags trimWAV reads. an extensible one names its real tag in
// the first two bytes of its subformat.
const (
	tagPCM        = 1
	tagFloat      = 3
	tagExtensible = 0xfffe
)

// chunk is a riff chunk: its id and its bytes, without the pad byte.
type chunk struct {
	id   string
	body []byte
}

// wav is an uncompressed wav: its chunks, in order, and what its fmt chunk
// says of the frames in its data chunk.
type wav struct {
	chunks []chunk
	data   []byte
	tag    int
	rate   int
	align  int // bytes a frame
	width  int // bytes a sample
}

// trimWAV returns the wav in with its silence cut.
func trimWAV(in []byte) ([]byte, error) {
	w, err := parseWAV(in)
	if err != nil {
		return nil, err
	}
	from, to, ok := w.sound()
	if !ok || from == 0 && to == len(w.data)/w.align {
		return in, nil
	}
	return w.cut(from, to), nil
}

// parseWAV reads in's chunks, refusing a wav whose sizes do not add up. bytes
// after the riff are ignored, and the last chunk may lack its pad byte.
func parseWAV(in []byte) (wav, error) {
	if len(in) < 12 || string(in[:4]) != "RIFF" || string(in[8:12]) != "WAVE" {
		return wav{}, errors.New("not a wav file")
	}
	riff := uint64(binary.LittleEndian.Uint32(in[4:]))
	if riff < 4 || riff > uint64(len(in)-8) {
		return wav{}, fmt.Errorf("malformed wav: its riff is %d bytes, the file holds %d", riff, len(in)-8)
	}
	var w wav
	var format []byte
	for rest := in[12 : 8+riff]; len(rest) > 0; {
		if len(rest) < 8 {
			return wav{}, fmt.Errorf("malformed wav: %d bytes where a chunk should start", len(rest))
		}
		id, size := string(rest[:4]), uint64(binary.LittleEndian.Uint32(rest[4:]))
		rest = rest[8:]
		if size > uint64(len(rest)) {
			return wav{}, fmt.Errorf("malformed wav: chunk %q is %d bytes, only %d are left", id, size, len(rest))
		}
		n := int(size)
		c := chunk{id: id, body: rest[:n]}
		switch {
		case id == "fmt " && format == nil:
			format = c.body
		case id == "data" && w.data == nil:
			w.data = c.body
		case id == "fact" && n < 4:
			return wav{}, fmt.Errorf("malformed wav: its fact chunk is %d bytes, want at least 4", n)
		}
		w.chunks = append(w.chunks, c)
		rest = rest[min(n+n%2, len(rest)):]
	}
	if format == nil || w.data == nil {
		return wav{}, errors.New("a wav with no fmt or no data chunk")
	}
	if err := w.readFormat(format); err != nil {
		return wav{}, err
	}
	if len(w.data)%w.align != 0 {
		return wav{}, fmt.Errorf("malformed wav: %d bytes of data are not whole %d-byte frames", len(w.data), w.align)
	}
	return w, nil
}

// readFormat sets what format, the body of a fmt chunk, says of w's frames.
func (w *wav) readFormat(format []byte) error {
	if len(format) < 16 {
		return fmt.Errorf("malformed wav: its fmt chunk is %d bytes, want at least 16", len(format))
	}
	w.tag = int(binary.LittleEndian.Uint16(format))
	if w.tag == tagExtensible && len(format) >= 26 {
		w.tag = int(binary.LittleEndian.Uint16(format[24:]))
	}
	channels := int(binary.LittleEndian.Uint16(format[2:]))
	w.rate = int(binary.LittleEndian.Uint32(format[4:]))
	w.align = int(binary.LittleEndian.Uint16(format[12:]))
	bits := int(binary.LittleEndian.Uint16(format[14:]))
	w.width = (bits + 7) / 8
	pcm := w.tag == tagPCM && w.width >= 1 && w.width <= 4
	if !pcm && !(w.tag == tagFloat && w.width == 4) {
		return fmt.Errorf("a wav of format %d with %d-bit samples: only 8 to 32-bit pcm and 32-bit float can be trimmed", w.tag, bits)
	}
	if channels == 0 || w.align != channels*w.width {
		return fmt.Errorf("malformed wav: %d-byte frames of %d channels of %d-bit samples", w.align, channels, bits)
	}
	return nil
}

// sound returns the frames to keep, from up to but not including to: the
// first loud one to the last and their padding; false when none is loud.
func (w wav) sound() (from, to int, ok bool) {
	frames := len(w.data) / w.align
	for from < frames && !w.loud(from) {
		from++
	}
	if from == frames {
		return 0, 0, false
	}
	to = frames
	for !w.loud(to - 1) {
		to--
	}
	padding := int(int64(w.rate) * paddingMS / 1000)
	return max(from-padding, 0), min(to+padding, frames), true
}

// loud says whether any channel of frame is above silence.
func (w wav) loud(frame int) bool {
	b := w.data[frame*w.align : (frame+1)*w.align]
	for ; len(b) > 0; b = b[w.width:] {
		if math.Abs(w.sample(b)) > silence {
			return true
		}
	}
	return false
}

// sample is the sample b starts with, full scale being 1.
func (w wav) sample(b []byte) float64 {
	switch {
	case w.tag == tagFloat:
		return float64(math.Float32frombits(binary.LittleEndian.Uint32(b)))
	case w.width == 1: // unsigned, 128 is zero
		return float64(int(b[0])-128) / (1 << 7)
	}
	// the sample's bytes at the top of 32 bits, so its sign is theirs.
	var v uint32
	for i := range w.width {
		v |= uint32(b[i]) << (8 * (4 - w.width + i))
	}
	return float64(int32(v)) / (1 << 31)
}

// cut returns w with only the frames from up to to, and its fact chunk, which
// a float wav must have, counting them. the chunks that point at frames (cue
// points, loops) are left out: they would point at the wrong ones.
func (w wav) cut(from, to int) []byte {
	var b bytes.Buffer
	b.WriteString("RIFF\x00\x00\x00\x00WAVE")
	written := false
	for _, c := range w.chunks {
		switch c.id {
		case "cue ", "plst", "smpl":
			continue
		case "fact":
			c.body = bytes.Clone(c.body)
			binary.LittleEndian.PutUint32(c.body, uint32(to-from))
		case "data":
			if written {
				continue
			}
			c.body, written = w.data[from*w.align:to*w.align], true
		}
		b.WriteString(c.id)
		b.Write(binary.LittleEndian.AppendUint32(nil, uint32(len(c.body))))
		b.Write(c.body)
		if len(c.body)%2 == 1 {
			b.WriteByte(0)
		}
	}
	out := b.Bytes()
	binary.LittleEndian.PutUint32(out[4:], uint32(len(out)-8))
	return out
}
