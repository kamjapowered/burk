package testkit

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"time"
)

// MP3Header is the vbr header an mp3's first frame may carry.
type MP3Header int

// the vbr headers: none (a plain cbr mp3), lame's Xing (and its cbr twin
// Info), and fraunhofer's VBRI.
const (
	NoHeader MP3Header = iota
	Xing
	Info
	VBRI
)

// MP3 is an mpeg layer iii stream: real frame headers around zero audio data.
type MP3 struct {
	Rate     int   // 32000, 44100, 48000 (mpeg 1); 16000, 22050, 24000 (mpeg 2)
	Mono     bool  // one channel, else stereo
	Bitrates []int // kbps of each audio frame, in order
	Header   MP3Header
	ID3      int // bytes of an id3v2 tag in front, header included; 0 for none
}

// Duration is the stream's true length: its audio frames times the samples
// each holds, over the rate. the header frame holds none.
func (m MP3) Duration() time.Duration {
	return time.Duration(len(m.Bitrates)) * time.Duration(m.samplesPerFrame()) * time.Second / time.Duration(m.Rate)
}

func (m MP3) mpeg1() bool { return m.Rate >= 32000 }

func (m MP3) samplesPerFrame() int {
	if m.mpeg1() {
		return 1152
	}
	return 576
}

// Bytes returns the stream: the id3v2 tag, the header frame, the audio
// frames. it panics on a rate or bitrate layer iii does not have.
func (m MP3) Bytes() []byte {
	var b bytes.Buffer
	if m.ID3 > 0 {
		body := m.ID3 - 10
		b.WriteString("ID3\x04\x00\x00")
		b.Write([]byte{byte(body >> 21 & 0x7f), byte(body >> 14 & 0x7f), byte(body >> 7 & 0x7f), byte(body & 0x7f)})
		b.Write(make([]byte, body)) // padding: valid in an id3v2 tag
	}
	var audio bytes.Buffer
	for _, kbps := range m.Bitrates {
		audio.Write(m.frame(kbps))
	}
	if m.Header != NoHeader {
		b.Write(m.headerFrame(audio.Len()))
	}
	b.Write(audio.Bytes())
	return b.Bytes()
}

// frame returns a frame at kbps, its audio data zero, never padded.
func (m MP3) frame(kbps int) []byte {
	coef := 144
	if !m.mpeg1() {
		coef = 72
	}
	f := make([]byte, coef*kbps*1000/m.Rate)
	copy(f, m.frameHeader(kbps))
	return f
}

// headerFrame returns the first frame, at the first audio frame's bitrate,
// carrying m.Header with the count of audio frames and of bytes after it.
func (m MP3) headerFrame(audioBytes int) []byte {
	f := m.frame(m.Bitrates[0])
	frames := uint32(len(m.Bitrates))
	var h bytes.Buffer
	at := 4 + 32 // VBRI sits after 32 bytes whatever the stream
	switch m.Header {
	case Xing, Info:
		at = 4 + m.sideInfo()
		h.WriteString(map[MP3Header]string{Xing: "Xing", Info: "Info"}[m.Header])
		for _, v := range []uint32{0x3, frames, uint32(audioBytes + len(f))} { // flags: frames, bytes
			binary.Write(&h, binary.BigEndian, v)
		}
	case VBRI:
		h.WriteString("VBRI")
		for _, v := range []any{uint16(1), uint16(0), uint16(75), uint32(audioBytes + len(f)), frames, uint16(0), uint16(1), uint16(2), uint16(0)} {
			binary.Write(&h, binary.BigEndian, v)
		}
	}
	if at+h.Len() > len(f) {
		panic(fmt.Sprintf("testkit: a %d kbps frame is too short for its vbr header", m.Bitrates[0]))
	}
	copy(f[at:], h.Bytes())
	return f
}

// sideInfo is how many bytes of side information follow a frame's header,
// where a Xing header starts.
func (m MP3) sideInfo() int {
	switch {
	case m.mpeg1() && !m.Mono:
		return 32
	case m.mpeg1() || !m.Mono:
		return 17
	}
	return 9
}

// frameHeader returns the 4 bytes of a layer iii frame header at kbps: no
// crc, no padding.
func (m MP3) frameHeader(kbps int) []byte {
	version, rates, bitrates := byte(0b10), []int{22050, 24000, 16000}, []int{0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160}
	if m.mpeg1() {
		version, rates, bitrates = 0b11, []int{44100, 48000, 32000}, []int{0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320}
	}
	ri, bi := indexOf(rates, m.Rate), indexOf(bitrates, kbps)
	if ri < 0 || bi < 1 {
		panic(fmt.Sprintf("testkit: no layer iii frame at %d Hz, %d kbps", m.Rate, kbps))
	}
	mode := byte(0b00) // stereo
	if m.Mono {
		mode = 0b11
	}
	return []byte{0xff, 0xe0 | version<<3 | 0b01<<1 | 1, byte(bi)<<4 | byte(ri)<<2, mode << 6}
}

func indexOf(list []int, v int) int {
	for i, x := range list {
		if x == v {
			return i
		}
	}
	return -1
}
