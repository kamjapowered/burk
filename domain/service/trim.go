package service

import (
	"bytes"
	"errors"
	"fmt"

	"burk/domain/model"
	"burk/domain/port"
)

// WithTrimmer makes x cut audio silence through trimmer.
func (x *Index) WithTrimmer(trimmer port.AudioTrimmer) *Index {
	x.trimmer = trimmer
	return x
}

// TrimmedRaw is RawAsset with an audio asset's silence cut; any other asset
// is RawAsset's. the trimmed bytes are kept in the cache beside the pack's,
// so seeking does not trim again.
func (x *Index) TrimmedRaw(roots []model.Root, a model.Asset) (Raw, error) {
	if a.Kind != model.KindAudio {
		return x.rawOf(roots, a)
	}
	load := func() ([]byte, error) {
		data, err := x.readAsset(roots, a)
		if err != nil {
			return nil, err
		}
		return x.trim(a, data)
	}
	var data []byte
	var err error
	if x.cache != nil {
		data, err = x.cache.Get(cacheKey(a)+"\x00trimmed", load)
	} else {
		data, err = load()
	}
	if err != nil {
		return Raw{}, fmt.Errorf("read %s trimmed: %w", a.Locator, err)
	}
	return Raw{Asset: a, Content: bytes.NewReader(data)}, nil
}

// trim returns data, a's bytes, with its silence cut.
func (x *Index) trim(a model.Asset, data []byte) ([]byte, error) {
	if x.trimmer == nil {
		return nil, errors.New("no audio trimmer")
	}
	return x.trimmer.Trim(a.Path, data)
}

// trimmedAssets returns the locators of the assets of selection that req
// exports trimmed: its audio when it asks for it, or, for a restore, what
// the manifest m says was.
func trimmedAssets(selection []model.Asset, req ExportRequest, m model.Manifest) map[string]bool {
	trimmed := map[string]bool{}
	if len(req.IDs) == 0 {
		for _, f := range m.Files {
			trimmed[f.Pack+"!/"+f.Path] = f.Trimmed
		}
		return trimmed
	}
	for _, a := range selection {
		trimmed[a.Locator] = req.Trim && a.Kind == model.KindAudio
	}
	return trimmed
}

// copyStep writes s's asset, trimmed when s says so, into s.File, and
// returns what it wrote.
func (x *Index) copyStep(src *packSource, game port.Game, s Step) (model.FileSum, error) {
	if !s.Trimmed {
		return copyAsset(src, game, s)
	}
	fsys, name, err := src.file(s.Asset)
	if err != nil {
		return model.FileSum{}, err
	}
	f, err := fsys.Open(name)
	if err != nil {
		return model.FileSum{}, err
	}
	defer f.Close()
	data, err := readWhole(f, s.Asset)
	if err != nil {
		return model.FileSum{}, err
	}
	if data, err = x.trim(s.Asset, data); err != nil {
		return model.FileSum{}, err
	}
	var got model.FileSum
	err = game.Write(s.File, bytes.NewReader(data), func(sum model.FileSum) error {
		got = sum
		return nil
	})
	return got, err
}
