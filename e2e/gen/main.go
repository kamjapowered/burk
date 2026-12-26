// Command gen writes the synthetic packs the browser checks run burk serve
// on (decisions/0009): generated images, audio, an svg, a font and a nested
// zip, built by testkit, never a file from a real pack.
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
	if len(os.Args) != 2 && !(len(os.Args) == 3 && os.Args[2] == "--categories") {
		fmt.Fprintln(os.Stderr, "usage: go run ./e2e/gen <dir> [--categories]")
		os.Exit(2)
	}
	dir := os.Args[1]
	if _, err := os.Stat(dir); err == nil {
		log.Fatalf("gen: %s exists: give a folder that does not", dir)
	}
	write(fatal{}, dir)
	if len(os.Args) == 3 {
		testkit.WriteZip(fatal{}, filepath.Join(dir, "categories.zip"), testkit.Categories(fatal{})...)
	}
}

// write builds the root at dir:
//
//	kenney.zip   Sprites/door_open.png (16×16), Sprites/doorway.png (16×32),
//	             Sprites/Forest/tree.png (32×32), Audio/door_open.ogg (0.5 s),
//	             Audio/footstep_grass.wav (0.25 s), Audio/theme_long.wav
//	             (10 min, 9.6 MB: a seek past what the browser read asks
//	             for a range), Vector/door.svg, Fonts/blocky.ttf (a real
//	             font, family Blocky), Nested/extra.zip: blip.wav (0.05 s),
//	             Textures/stone_big.png (512×384), Textures/stone_wide.jpg
//	             (600×400): larger than a thumbnail
//	             Sprites/roof.png (16×16), License.txt, Docs/readme.md: its
//	             licence candidates, in that order
//	sounds/      rain.wav (1 s): a folder pack, no licence candidate
//	town pack.zip  Licence.md, Docs/credits.txt: its candidates, in that
//	             order; Tiles/cobble.png, Tiles/roof.png (16×16), and
//	             Extras (15\x81).zip, its name in cp437 (Extras (15ü).zip):
//	             Tiles/well.png (16×16), CREDITS.txt
//	pickup.zip   the search screen's pack, every kind once or more:
//	             Sprites/pickup_coin.png, pickup_heart.png,
//	             pickup_chest.png (16×16), pickup_gem_blue.png (11×9),
//	             Audio/pickup_coin_01.ogg (0.4 s), Fonts/pickup_pixel.ttf
//	             (family Pickup), Models/pickup_crate.glb,
//	             pickup_extra.unitypackage, Audio/pickup_sfx.flp,
//	             License.txt: its candidate
//	meadow.zip   the pack page's licence form: Tiles/meadow_flower.png
//	             (16×16) and five candidates, in this order: License.txt,
//	             COPYING, terms.pdf, Docs/credits.txt, Docs/readme.md
//	grid.zip     Cells/cell_00000.png … the grid's 10,000: 8,000 png (8×8),
//	             then 1,500 wav (0.05 s), then 500 ttf, numbered on
//
// "pickup" finds pickup.zip's 10 (its name matches License.txt too): 4
// image, 1 each of audio, font and model, 3 other (one archive). "door" finds door_open.png, door_open.ogg and door.svg; "blip" the nested
// zip's blip.wav; "stone" the two textures; "cell" grid.zip's 10,000,
// "wav" its 1,500 and 4 more; "roof" kenney's and the town pack's.
func write(t testing.TB, dir string) {
	writeGrid(t, filepath.Join(dir, "grid.zip"))
	nested := testkit.ZipBytes(t, testkit.File{Path: "blip.wav", Data: testkit.WAV(8000, 1, 16, 400)})
	testkit.WriteZip(t, filepath.Join(dir, "kenney.zip"),
		testkit.File{Path: "Sprites/door_open.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Sprites/doorway.png", Data: testkit.PNG(t, 16, 32)},
		testkit.File{Path: "Sprites/Forest/tree.png", Data: testkit.PNG(t, 32, 32)},
		testkit.File{Path: "Audio/door_open.ogg", Data: testkit.OggVorbis(44100, 1, 22050)},
		testkit.File{Path: "Audio/footstep_grass.wav", Data: testkit.WAV(8000, 1, 16, 2000)},
		testkit.File{Path: "Audio/theme_long.wav", Data: testkit.WAV(8000, 1, 16, 8000*600)},
		testkit.File{Path: "Vector/door.svg", Data: testkit.SVG(`width="16" height="16"`)},
		testkit.File{Path: "Fonts/blocky.ttf", Data: testkit.TTF("Blocky")},
		testkit.File{Path: "Nested/extra.zip", Data: nested},
		testkit.File{Path: "Textures/stone_big.png", Data: testkit.PNG(t, 512, 384)},
		testkit.File{Path: "Textures/stone_wide.jpg", Data: testkit.JPEG(t, 600, 400)},
		testkit.File{Path: "Sprites/roof.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "License.txt", Data: []byte("CC0, kenney.nl")},
		testkit.File{Path: "Docs/readme.md", Data: []byte("# kenney")},
	)
	testkit.WriteZip(t, filepath.Join(dir, "pickup.zip"),
		testkit.File{Path: "Sprites/pickup_coin.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Sprites/pickup_heart.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Sprites/pickup_gem_blue.png", Data: testkit.PNG(t, 11, 9)},
		testkit.File{Path: "Sprites/pickup_chest.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Audio/pickup_coin_01.ogg", Data: testkit.OggVorbis(44100, 1, 17640)},
		testkit.File{Path: "Fonts/pickup_pixel.ttf", Data: testkit.TTF("Pickup")},
		testkit.File{Path: "Models/pickup_crate.glb", Data: []byte("glTF\x02\x00\x00\x00not a real model")},
		testkit.Placeholder("pickup_extra.unitypackage"),
		testkit.File{Path: "Audio/pickup_sfx.flp", Data: []byte("FLhd not a real project")},
		testkit.File{Path: "License.txt", Data: []byte("CC0")},
	)
	testkit.WriteZip(t, filepath.Join(dir, "meadow.zip"),
		testkit.File{Path: "Tiles/meadow_flower.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Docs/readme.md", Data: []byte("# meadow")},
		testkit.File{Path: "Docs/credits.txt", Data: []byte("meadow by someone")},
		testkit.File{Path: "terms.pdf", Data: []byte("%PDF-1.4 not a real pdf")},
		testkit.File{Path: "COPYING", Data: []byte("copy freely")},
		testkit.File{Path: "License.txt", Data: []byte("CC-BY 4.0")},
	)
	testkit.WriteFiles(t, filepath.Join(dir, "sounds"),
		testkit.File{Path: "rain.wav", Data: testkit.WAV(8000, 1, 16, 8000)})
	extras := testkit.ZipBytes(t,
		testkit.File{Path: "Tiles/well.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "CREDITS.txt", Data: []byte("tiles by someone")})
	testkit.WriteZip(t, filepath.Join(dir, "town pack.zip"),
		testkit.File{Path: "Licence.md", Data: []byte("# licence\n\npersonal and commercial use")},
		testkit.File{Path: "Docs/credits.txt", Data: []byte("town by someone")},
		testkit.File{Path: "Tiles/cobble.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Tiles/roof.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Extras (15\x81).zip", Data: extras, NonUTF8: true},
	)
}

// the grid's assets, by kind: gridImages png, then gridSounds wav, then
// gridFonts ttf.
const (
	gridImages = 8000
	gridSounds = 1500
	gridFonts  = 500
)

// writeGrid writes the zip of the grid's 10,000 assets at path. every file
// of a kind holds the same bytes.
func writeGrid(t testing.TB, path string) {
	png, wav, ttf := testkit.PNG(t, 8, 8), testkit.WAV(8000, 1, 16, 400), []byte("\x00\x01\x00\x00not a real font")
	files := make([]testkit.File, 0, gridImages+gridSounds+gridFonts)
	for i := range gridImages + gridSounds + gridFonts {
		ext, data := "png", png
		switch {
		case i >= gridImages+gridSounds:
			ext, data = "ttf", ttf
		case i >= gridImages:
			ext, data = "wav", wav
		}
		files = append(files, testkit.File{Path: fmt.Sprintf("Cells/cell_%05d.%s", i, ext), Data: data})
	}
	testkit.WriteZip(t, path, files...)
}
