package testkit

import (
	"bytes"
	"encoding/binary"
)

// the audio builders write headers and framing by hand, from the formats'
// specs, around silent or zero payloads: a probe needs only those to tell a
// sound's length, never a codec.

// WAV returns a pcm wav of samples frames (one sample per channel each) at
// rate, with a LIST chunk of odd size, padded, between fmt and data, as
// editors write it. its length is samples / rate.
func WAV(rate, channels, bits, samples int) []byte {
	align := channels * bits / 8
	var b bytes.Buffer
	chunk := func(id string, body []byte) {
		b.WriteString(id)
		binary.Write(&b, binary.LittleEndian, uint32(len(body)))
		b.Write(body)
		if len(body)%2 == 1 {
			b.WriteByte(0)
		}
	}
	var fmtc bytes.Buffer
	for _, v := range []any{uint16(1), uint16(channels), uint32(rate), uint32(rate * align), uint16(align), uint16(bits)} {
		binary.Write(&fmtc, binary.LittleEndian, v)
	}
	b.WriteString("RIFF")
	b.Write([]byte{0, 0, 0, 0}) // the riff size, set below
	b.WriteString("WAVE")
	chunk("fmt ", fmtc.Bytes())
	chunk("LIST", []byte("INFOx"))
	chunk("data", make([]byte, samples*align))
	out := b.Bytes()
	binary.LittleEndian.PutUint32(out[4:], uint32(len(out)-8))
	return out
}

// FLAC returns a flac whose STREAMINFO says samples frames at rate, followed
// by a padding block and a few bytes standing in for the first frame. its
// length is samples / rate.
func FLAC(rate, channels, bits int, samples int64) []byte {
	var b bytes.Buffer
	b.WriteString("fLaC")
	b.Write([]byte{0x00, 0, 0, 34}) // STREAMINFO, not the last block, 34 bytes
	binary.Write(&b, binary.BigEndian, uint16(4096))
	binary.Write(&b, binary.BigEndian, uint16(4096))
	b.Write([]byte{0, 0, 0, 0, 0, 0}) // min and max frame size: unknown
	packed := uint64(rate)<<44 | uint64(channels-1)<<41 | uint64(bits-1)<<36 | uint64(samples)
	binary.Write(&b, binary.BigEndian, packed)
	b.Write(make([]byte, 16))      // the md5 of the decoded audio: unset
	b.Write([]byte{0x81, 0, 0, 8}) // PADDING, the last block, 8 bytes
	b.Write(make([]byte, 8))
	b.Write([]byte{0xff, 0xf8, 0x69, 0x08, 0x00, 0x00}) // a frame header's start
	return b.Bytes()
}

// OggVorbis returns an ogg vorbis stream of samples frames at rate: its three
// header packets, then pages whose granule positions climb to samples, the
// last marked end of stream. its length is samples / rate.
func OggVorbis(rate, channels int, samples int64) []byte {
	var id bytes.Buffer
	id.WriteString("\x01vorbis")
	for _, v := range []any{uint32(0), uint8(channels), uint32(rate), int32(0), int32(128000), int32(0)} {
		binary.Write(&id, binary.LittleEndian, v)
	}
	id.Write([]byte{0xb8, 0x01}) // block sizes 256 and 2048, the framing bit
	comment := append([]byte("\x03vorbis"), 7, 0, 0, 0)
	comment = append(comment, "testkit"...)
	comment = append(comment, 0, 0, 0, 0, 1)
	setup := append([]byte("\x05vorbis"), make([]byte, 40)...)
	return oggStream(0x766f7262, [][]byte{id.Bytes(), comment, setup}, samples)
}

// OggOpus returns an ogg opus stream of samples frames at 48 kHz after
// preSkip frames of priming, as every opus stream counts them whatever the
// inputRate its OpusHead records. its length is samples / 48 kHz.
func OggOpus(channels, preSkip, inputRate int, samples int64) []byte {
	var head bytes.Buffer
	head.WriteString("OpusHead")
	for _, v := range []any{uint8(1), uint8(channels), uint16(preSkip), uint32(inputRate), int16(0), uint8(0)} {
		binary.Write(&head, binary.LittleEndian, v)
	}
	tags := append([]byte("OpusTags"), 7, 0, 0, 0)
	tags = append(tags, "testkit"...)
	tags = append(tags, 0, 0, 0, 0)
	return oggStream(0x6f707573, [][]byte{head.Bytes(), tags}, int64(preSkip)+samples)
}

// oggStream returns one logical stream of serial: each header packet on a
// page of its own, granule 0, the first marked beginning of stream, then
// four audio pages whose granule positions climb to last.
func oggStream(serial uint32, headers [][]byte, last int64) []byte {
	var b bytes.Buffer
	seq := uint32(0)
	for i, h := range headers {
		flags := byte(0)
		if i == 0 {
			flags = 0x02
		}
		b.Write(oggPage(flags, 0, serial, seq, h))
		seq++
	}
	const pages = 4
	for i := int64(1); i <= pages; i++ {
		flags := byte(0)
		if i == pages {
			flags = 0x04
		}
		b.Write(oggPage(flags, last*i/pages, serial, seq, make([]byte, 700)))
		seq++
	}
	return b.Bytes()
}

// oggPage returns one ogg page holding packet whole, its crc set.
func oggPage(flags byte, granule int64, serial, seq uint32, packet []byte) []byte {
	var lacing []byte
	n := len(packet)
	for ; n >= 255; n -= 255 {
		lacing = append(lacing, 255)
	}
	lacing = append(lacing, byte(n))
	var b bytes.Buffer
	b.WriteString("OggS")
	b.WriteByte(0) // version
	b.WriteByte(flags)
	binary.Write(&b, binary.LittleEndian, granule)
	binary.Write(&b, binary.LittleEndian, serial)
	binary.Write(&b, binary.LittleEndian, seq)
	b.Write([]byte{0, 0, 0, 0}) // the crc, set below
	b.WriteByte(byte(len(lacing)))
	b.Write(lacing)
	b.Write(packet)
	page := b.Bytes()
	binary.LittleEndian.PutUint32(page[22:], oggCRC(page))
	return page
}

// oggCRC is ogg's page checksum: crc-32 with polynomial 0x04c11db7, not
// reflected, starting from zero.
func oggCRC(data []byte) uint32 {
	var crc uint32
	for _, d := range data {
		crc ^= uint32(d) << 24
		for range 8 {
			if crc&0x80000000 != 0 {
				crc = crc<<1 ^ 0x04c11db7
			} else {
				crc <<= 1
			}
		}
	}
	return crc
}
