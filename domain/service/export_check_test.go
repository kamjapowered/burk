package service

import (
	"bytes"
	"errors"
	"hash/crc32"
	"io"
	"io/fs"
	"testing"
	"testing/fstest"

	"burk/domain/model"
	"burk/domain/port"
)

// exportIndex is an index holding a folder pack and its assets, by id.
type exportIndex struct {
	port.Index
	pack   model.Pack
	assets map[string]model.Asset
}

func (x exportIndex) Asset(id string) (model.Asset, bool, error) {
	a, ok := x.assets[id]
	return a, ok, nil
}

func (x exportIndex) Packs() ([]model.Pack, error) { return []model.Pack{x.pack}, nil }

// mapRoot opens a root held in memory.
type mapRoot struct{ fstest.MapFS }

func (mapRoot) Close() error { return nil }

type mapOpener struct{ root fstest.MapFS }

func (o mapOpener) OpenRoot(string) (port.FS, error) { return mapRoot{o.root}, nil }

func (mapOpener) OpenZip(fs.FS, string) (port.Zip, error) { return nil, errors.New("no zips here") }

// noLicences has no confirmation.
type noLicences struct{}

func (noLicences) Read() (map[string]model.Licence, error) { return nil, nil }

func (noLicences) Update(func(map[string]model.Licence) error) error { return nil }

// memGame is a game held in memory: its files and its manifest.
type memGame struct {
	files    map[string][]byte
	manifest *model.Manifest
}

func (g *memGame) Open(string) (port.Game, error) { return g, nil }

func (g *memGame) List() ([]string, error) { return []string{"demo"}, nil }

func (g *memGame) Lock() (func() error, error) { return func() error { return nil }, nil }

func (g *memGame) Manifest() (model.Manifest, bool, error) {
	if g.manifest == nil {
		return model.Manifest{}, false, nil
	}
	return *g.manifest, true, nil
}

func (g *memGame) Sums([]string) (map[string]model.FileSum, error) { return nil, nil }

func (g *memGame) Write(file string, r io.Reader, check func(model.FileSum) error) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	if err := check(model.FileSum{Size: int64(len(data)), CRC32: crc32.ChecksumIEEE(data)}); err != nil {
		return err
	}
	g.files[file] = data
	return nil
}

func (g *memGame) WriteManifest(m model.Manifest) error {
	g.manifest = &m
	return nil
}

func TestExportChecksTheCopy(t *testing.T) {
	data := []byte("RIFF rain")
	cases := []struct {
		name  string
		size  int64
		crc   uint32
		wrote bool
	}{
		{"a_copy_matching_the_index_is_written", int64(len(data)), crc32.ChecksumIEEE(data), true},
		{"a_copy_whose_size_differs_from_the_index_is_refused", int64(len(data)) + 1, crc32.ChecksumIEEE(data), false},
		{"a_copy_whose_crc32_differs_from_the_index_is_refused", int64(len(data)), crc32.ChecksumIEEE(data) + 1, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			pack := model.Pack{Key: "assets/sounds", Name: "sounds", Kind: model.PackFolder, Path: "sounds"}
			a := model.NewAsset(pack.Key, "rain.wav", c.size)
			a.CRC32, a.HasCRC32 = c.crc, true
			index := exportIndex{pack: pack, assets: map[string]model.Asset{a.ID: a}}
			game := &memGame{files: map[string][]byte{}}
			x := NewIndex(mapOpener{fstest.MapFS{"sounds/rain.wav": {Data: data}}}, index).
				WithLicences(noLicences{}).WithGames(game)
			_, err := x.Export([]model.Root{{Name: "assets", Path: "/assets"}}, ExportRequest{Game: "demo", IDs: []string{a.ID}})
			got, wrote := game.files["audio/rain.wav"]
			if c.wrote && (err != nil || !bytes.Equal(got, data)) {
				t.Errorf("Export = %v, audio/rain.wav %q, want it written", err, got)
			}
			if !c.wrote && (err == nil || wrote) {
				t.Errorf("Export = %v, wrote %v, want it refused and nothing written", err, wrote)
			}
			if !c.wrote && game.manifest != nil && len(game.manifest.Files) > 0 {
				t.Errorf("Export recorded %+v, want no entry for a refused copy", game.manifest.Files)
			}
		})
	}
}
