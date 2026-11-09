// Command gen writes the synthetic packs the browser checks run burk serve
// on (decisions/0009): generated images, audio, an svg, a font-named file
// and a nested zip, built by testkit, never a file from a real pack.
//
//	go run ./e2e/gen <dir>
//
// <dir> must not exist yet; it becomes the root.
package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"testing"

	"burk/testkit"
)

// fatal stands in for the testing.TB testkit takes: a failure ends gen.
// only Helper and Fatalf are ever called; any other method would panic on
// the nil interface.
type fatal struct{ testing.TB }

func (fatal) Helper() {}

func (fatal) Fatalf(format string, args ...any) { log.Fatalf("gen: "+format, args...) }

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: go run ./e2e/gen <dir>")
		os.Exit(2)
	}
	dir := os.Args[1]
	if _, err := os.Stat(dir); err == nil {
		log.Fatalf("gen: %s exists: give a folder that does not", dir)
	}
	write(fatal{}, dir)
}

// write builds the root at dir:
//
//	kenney.zip   Sprites/door_open.png (16×16), Sprites/doorway.png (16×32),
//	             Sprites/Forest/tree.png (32×32), Audio/door_open.ogg (0.5 s),
//	             Audio/footstep_grass.wav (0.25 s), Vector/door.svg,
//	             Fonts/blocky.ttf, Nested/extra.zip: blip.wav (0.05 s)
//	sounds/      rain.wav (1 s): a folder pack
//
// "door" finds door_open.png, door_open.ogg and door.svg; "blip" the nested
// zip's blip.wav.
func write(t testing.TB, dir string) {
	nested := testkit.ZipBytes(t, testkit.File{Path: "blip.wav", Data: testkit.WAV(8000, 1, 16, 400)})
	testkit.WriteZip(t, filepath.Join(dir, "kenney.zip"),
		testkit.File{Path: "Sprites/door_open.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Sprites/doorway.png", Data: testkit.PNG(t, 16, 32)},
		testkit.File{Path: "Sprites/Forest/tree.png", Data: testkit.PNG(t, 32, 32)},
		testkit.File{Path: "Audio/door_open.ogg", Data: testkit.OggVorbis(44100, 1, 22050)},
		testkit.File{Path: "Audio/footstep_grass.wav", Data: testkit.WAV(8000, 1, 16, 2000)},
		testkit.File{Path: "Vector/door.svg", Data: testkit.SVG(`width="16" height="16"`)},
		testkit.File{Path: "Fonts/blocky.ttf", Data: []byte("\x00\x01\x00\x00not a real font")},
		testkit.File{Path: "Nested/extra.zip", Data: nested},
	)
	testkit.WriteFiles(t, filepath.Join(dir, "sounds"),
		testkit.File{Path: "rain.wav", Data: testkit.WAV(8000, 1, 16, 8000)})
}
