package service

import (
	"bytes"
	"errors"
	"fmt"
	"hash/crc32"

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
func (x *Index) TrimmedRaw(roots []model.Root, a model.Asset, thresholds ...int) (Raw, error) {
	db := model.DefaultAudioTrimDB
	if len(thresholds) > 0 && thresholds[0] != 0 {
		db = thresholds[0]
	}
	if err := model.CheckAudioTrimDB(db); err != nil {
		return Raw{}, err
	}
	if a.Kind != model.KindAudio {
		return x.rawOf(roots, a)
	}
	load := func() ([]byte, error) {
		data, err := x.readAsset(roots, a)
		if err != nil {
			return nil, err
		}
		return x.trim(a, data, db)
	}
	var data []byte
	var err error
	if x.cache != nil {
		data, err = x.cache.Get(fmt.Sprintf("%s\x00trimmed:%d", cacheKey(a), db), load)
	} else {
		data, err = load()
	}
	if err != nil {
		return Raw{}, fmt.Errorf("read %s trimmed: %w", a.Locator, err)
	}
	return Raw{Asset: a, Content: bytes.NewReader(data)}, nil
}

// trim returns data, a's bytes, with its silence cut.
func (x *Index) trim(a model.Asset, data []byte, db int) ([]byte, error) {
	if x.trimmer == nil {
		return nil, errors.New("no audio trimmer")
	}
	return x.trimmer.Trim(a.Path, data, db)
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

// unrecorded returns the assets of selection that trimmed holds, m does not,
// and whose target disk holds: whether that file is theirs takes trimming
// them to know. a target m gives to another asset is a conflict without it.
func unrecorded(selection []model.Asset, to string, folders map[string]string, trimmed map[string]bool, m model.Manifest, disk map[string]model.FileSum) []model.Asset {
	recorded, owned := map[string]bool{}, map[string]bool{}
	for _, f := range m.Files {
		recorded[f.Pack+"!/"+f.Path], owned[f.File] = true, true
	}
	var assets []model.Asset
	for _, a := range selection {
		file := target(a, folderOf(a, to, folders))
		if _, onDisk := disk[file]; onDisk && trimmed[a.Locator] && !recorded[a.Locator] && !owned[file] {
			assets = append(assets, a)
		}
	}
	return assets
}

// trimmedSums returns the size and crc32 of each of assets trimmed, by
// locator.
func (x *Index) trimmedSums(roots []model.Root, assets []model.Asset, db int) (map[string]model.FileSum, error) {
	if len(assets) == 0 {
		return nil, nil
	}
	src, err := x.packSource(roots)
	if err != nil {
		return nil, err
	}
	defer src.close()
	sums := map[string]model.FileSum{}
	for _, a := range assets {
		data, err := x.readTrimmed(src, a, db)
		if err != nil {
			return nil, fmt.Errorf("compare %s trimmed with the game's file: %w", a.Locator, err)
		}
		sums[a.Locator] = model.FileSum{Size: int64(len(data)), CRC32: crc32.ChecksumIEEE(data)}
	}
	return sums, nil
}

// readTrimmed returns a's bytes, checked against the index, with its silence
// cut.
func (x *Index) readTrimmed(src *packSource, a model.Asset, db int) ([]byte, error) {
	fsys, name, err := src.file(a)
	if err != nil {
		return nil, err
	}
	f, err := fsys.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := readWhole(f, a)
	if err != nil {
		return nil, err
	}
	return x.trim(a, data, db)
}

// copyStep writes s's asset, trimmed when s says so, into s.File, and
// returns what it wrote.
func (x *Index) copyStep(src *packSource, game port.Game, s Step, db int) (model.FileSum, error) {
	if !s.Trimmed {
		return copyAsset(src, game, s)
	}
	data, err := x.readTrimmed(src, s.Asset, db)
	if err != nil {
		return model.FileSum{}, err
	}
	var got model.FileSum
	err = game.Write(s.File, bytes.NewReader(data), func(sum model.FileSum) error {
		got = sum
		return nil
	})
	return got, err
}
