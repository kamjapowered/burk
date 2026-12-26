package testkit

import (
	"encoding/base64"
	"encoding/binary"
	"math"
	"testing"
)

// Categories builds one pack with each tab represented. Only the WebM needs
// to decode in a browser; the MP4 and MOV are used for raw response headers.
func Categories(t testing.TB) []File {
	t.Helper()
	return []File{
		{Path: "picture.png", Data: PNG(t, 8, 8)},
		{Path: "sound.wav", Data: WAV(8000, 1, 16, 800)},
		{Path: "preview.webm", Data: previewWebM(t)},
		{Path: "sample.MP4", Data: []byte("\x00\x00\x00\x18ftypisom")},
		{Path: "sample.mov", Data: []byte("\x00\x00\x00\x18ftypqt  ")},
		{Path: "still.obj", Data: []byte("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n")},
		{Path: "motion.glb", Data: clipGLB()},
		{Path: "letters.ttf", Data: TTF("Fixture")},
		Placeholder("extra.rar"),
		Placeholder("extra.7z"),
		Placeholder("scene.unitypackage"),
		{Path: "scene.BLEND", Data: []byte("BLENDER")},
		{Path: "notes.txt", Data: []byte("notes")},
	}
}

// clipGLB is a triangle translated by a 1.5 s animation.
func clipGLB() []byte {
	js := []byte(`{
		"asset":{"version":"2.0"},
		"scene":0,"scenes":[{"nodes":[0]}],
		"nodes":[{"mesh":0}],
		"meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],
		"buffers":[{"byteLength":68}],
		"bufferViews":[
			{"buffer":0,"byteOffset":0,"byteLength":36},
			{"buffer":0,"byteOffset":36,"byteLength":8},
			{"buffer":0,"byteOffset":44,"byteLength":24}
		],
		"accessors":[
			{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3","min":[0,0,0],"max":[1,1,0]},
			{"bufferView":1,"componentType":5126,"count":2,"type":"SCALAR","min":[0],"max":[1.5]},
			{"bufferView":2,"componentType":5126,"count":2,"type":"VEC3"}
		],
		"animations":[{"name":"Walk","samplers":[{"input":1,"output":2}],"channels":[{"sampler":0,"target":{"node":0,"path":"translation"}}]}]
	}`)
	for len(js)%4 != 0 {
		js = append(js, ' ')
	}
	var bin []byte
	for _, v := range []float32{
		0, 0, 0, 1, 0, 0, 0, 1, 0, // positions
		0, 1.5, // animation time
		0, 0, 0, 1, 0, 0, // translation
	} {
		bin = binary.LittleEndian.AppendUint32(bin, math.Float32bits(v))
	}
	out := binary.LittleEndian.AppendUint32([]byte("glTF"), 2)
	out = binary.LittleEndian.AppendUint32(out, uint32(28+len(js)+len(bin)))
	out = binary.LittleEndian.AppendUint32(out, uint32(len(js)))
	out = append(append(out, "JSON"...), js...)
	out = binary.LittleEndian.AppendUint32(out, uint32(len(bin)))
	out = append(out, "BIN\x00"...)
	return append(out, bin...)
}

// previewWebM is a silent 32x32 red frame repeated for four seconds at 4 fps.
// Generated from ffmpeg's color source with libvpx, without input files.
func previewWebM(t testing.TB) []byte {
	t.Helper()
	data, err := base64.StdEncoding.DecodeString(
		"GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAMvEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZU" +
			"rmtTrIHGTbuMU6uEElTDZ1OsggEiTbuMU6uEHFO7a1OsggMZ7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
			"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRM" +
			"YXZmV0GETGF2ZkSJiECvQAAAAAAAFlSua9euAQAAAAAAAE7XgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+OD" +
			"hA7msoDgkLCBILqBIJqBAlWwhFW5gQFV7oEA7AEAAAAAAAACAAASVMNn0HNzzWPAi2PFiAAAAAAAAAABZ8iYRaOHRU5DT0RFUkSH" +
			"i0xhdmMgbGlidnB4Z8ihRaOIRFVSQVRJT05Eh5MwMDowMDowNC4wMDAwMDAwMDAAH0O2dUGc54EAo76BAACAEAMAnQEqIAAgAABH" +
			"CIWFiIWEiAICAnWqA/gD+gIIWQy9AP79bvP/45k3MMT/jm3/8WE8DijI//FRAKOVgQD6ALEBAAUQrAAYABhYL/QACHAAo5WBAfQA" +
			"sQEABRCsABgAGFgv9AAIcACjlYEC7gCxAQAFEKwAGAAYWC/0AAhwAKOVgQPoALEBAAUQrAAYABhYL/QACHAAo5WBBOIAsQEABRCs" +
			"ABgAGFgv9AAIcACjlYEF3ACxAQAFEKwAGAAYWC/0AAhwAKOVgQbWALEBAAUQEBRgAGFgv9AAIcAAo5WBB9AAsQEABRCsABgAGFgv" +
			"9AAIcACjlYEIygCxAQAFEKwAGAAYWC/0AAhwAKOVgQnEALEBAAUQrAAYABhYL/QACHAAo5WBCr4AsQEABRCsABgAGFgv9AAIcACj" +
			"lYELuACxAQAFEKwAGAAYWC/0AAhwAKOVgQyyALEBAAUQrAAYABhYL/QACHAAo5WBDawAsQEABRCsABgAGFgv9AAIcACjlYEOpgCx" +
			"AQAFEKwAGAAYWC/0AAhwABxTu2uRu4+zgQC3iveBAfGCAXfwgQM=",
	)
	if err != nil {
		t.Fatalf("testkit: decode preview WebM: %v", err)
	}
	return data
}
