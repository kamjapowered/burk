package testkit

import (
	"bytes"
	"encoding/binary"
)

// ToneRate is ToneWAV's sample rate: 5 ms of it is 40 frames.
const ToneRate = 8000

// ToneWAV returns a 16-bit mono pcm wav of lead silent frames, tone frames of
// a square wave far above -50 dB, then tail silent frames.
func ToneWAV(lead, tone, tail int) []byte {
	var data bytes.Buffer
	for i := range lead + tone + tail {
		var v int16
		if i >= lead && i < lead+tone {
			v = 16000
			if (i-lead)/10%2 == 1 {
				v = -16000
			}
		}
		binary.Write(&data, binary.LittleEndian, v)
	}
	return PCMWAV(1, ToneRate, 1, 16, data.Bytes())
}

// PCMWAV wraps data, raw frames, in a wav of the format tag (1 int pcm, 3
// float), rate, channels and bits.
func PCMWAV(format, rate, channels, bits int, data []byte) []byte {
	align := channels * bits / 8
	var b bytes.Buffer
	le := func(vs ...any) {
		for _, v := range vs {
			binary.Write(&b, binary.LittleEndian, v)
		}
	}
	b.WriteString("RIFF")
	le(uint32(36 + len(data) + len(data)%2))
	b.WriteString("WAVEfmt ")
	le(uint32(16), uint16(format), uint16(channels), uint32(rate), uint32(rate*align), uint16(align), uint16(bits))
	b.WriteString("data")
	le(uint32(len(data)))
	b.Write(data)
	if len(data)%2 == 1 {
		b.WriteByte(0)
	}
	return b.Bytes()
}

// RoomToneWAV is one second each of a loud square wave followed by room
// tone at approximately -33, -38 and -45 dB, in that order.
func RoomToneWAV() []byte {
	var data []byte
	for _, amplitude := range []int16{16000, 734, 413, 184} {
		for i := range ToneRate {
			v := amplitude
			if i/10%2 == 1 {
				v = -v
			}
			data = binary.LittleEndian.AppendUint16(data, uint16(v))
		}
	}
	return PCMWAV(1, ToneRate, 1, 16, data)
}
