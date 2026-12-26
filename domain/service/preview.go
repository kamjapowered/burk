package service

import (
	"bytes"
	"errors"
	"fmt"
	"hash/crc32"
	"io"

	"burk/domain/model"
	"burk/domain/port"
)

// WithCache makes Raw keep the entries it reads, decompressed, in cache.
func (x *Index) WithCache(cache port.Cache) *Index {
	x.cache = cache
	return x
}

// Raw is an asset and its bytes, as its pack holds them: Content when they
// seek, else Stream, read once from the start. Close releases the pack.
type Raw struct {
	Asset   model.Asset
	Content io.ReadSeeker
	Stream  io.Reader
	close   func() error
}

// Close releases what Raw opened to read the asset.
func (r Raw) Close() error {
	if r.close == nil {
		return nil
	}
	return r.close()
}

// Raw returns the asset with id and its bytes, read out of its pack under
// roots, nested zips included; false when the index holds no asset with id.
// an asset within the cache's budget is read whole once, since a deflated
// entry cannot be read from the middle, and kept under its locator, size and
// crc32, so a changed file is never served from it. a larger one is never
// read whole: a loose file or a stored entry seeks in place, a deflated
// entry is a Stream. the caller closes the Raw.
func (x *Index) Raw(roots []model.Root, id string) (Raw, bool, error) {
	a, ok, err := x.LookupAsset(id)
	if err != nil || !ok {
		return Raw{}, false, err
	}
	r, err := x.rawOf(roots, a)
	if err != nil {
		return Raw{}, false, err
	}
	return r, true, nil
}

// LookupAsset reads the indexed metadata for id.
func (x *Index) LookupAsset(id string) (model.Asset, bool, error) {
	return x.index.Asset(id)
}

// RawAsset opens the bytes of an asset whose metadata was already read.
func (x *Index) RawAsset(roots []model.Root, a model.Asset) (Raw, error) {
	return x.rawOf(roots, a)
}

// rawOf is Raw of the asset a.
func (x *Index) rawOf(roots []model.Root, a model.Asset) (Raw, error) {
	if x.cache != nil && x.cache.Fits(a.Size) {
		data, err := x.cache.Get(cacheKey(a), func() ([]byte, error) { return x.readAsset(roots, a) })
		if err != nil {
			return Raw{}, fmt.Errorf("read %s: %w", a.Locator, err)
		}
		return Raw{Asset: a, Content: bytes.NewReader(data)}, nil
	}
	r, err := x.openAsset(roots, a)
	if err != nil {
		return Raw{}, fmt.Errorf("read %s: %w", a.Locator, err)
	}
	return r, nil
}

// cacheKey is what the cache keeps a's bytes under: a changed file has
// another.
func cacheKey(a model.Asset) string {
	return fmt.Sprintf("%s\x00%d\x00%08x", a.Locator, a.Size, a.CRC32)
}

// openAsset opens a in its pack without reading it, refusing a file whose
// size is not the index's.
func (x *Index) openAsset(roots []model.Root, a model.Asset) (Raw, error) {
	src, err := x.packSource(roots)
	if err != nil {
		return Raw{}, err
	}
	fsys, name, err := src.file(a)
	if err != nil {
		return Raw{}, errors.Join(err, src.close())
	}
	f, err := fsys.Open(name)
	if err != nil {
		return Raw{}, errors.Join(err, src.close())
	}
	r := Raw{Asset: a, close: func() error { return errors.Join(f.Close(), src.close()) }}
	info, err := f.Stat()
	if err == nil && info.Size() != a.Size {
		err = fmt.Errorf("%d bytes, the index says %d: the pack changed, run burk index", info.Size(), a.Size)
	}
	if err != nil {
		return Raw{}, errors.Join(err, r.Close())
	}
	if rs, ok := f.(io.ReadSeeker); ok {
		r.Content = rs
	} else {
		r.Stream = f
	}
	return r, nil
}

// readAsset reads a whole out of its pack, as readWhole does.
func (x *Index) readAsset(roots []model.Root, a model.Asset) ([]byte, error) {
	r, err := x.openAsset(roots, a)
	if err != nil {
		return nil, err
	}
	src := r.Stream
	if r.Content != nil {
		src = r.Content
	}
	data, err := readWhole(src, a)
	if err != nil {
		return nil, errors.Join(err, r.Close())
	}
	return data, r.Close()
}

// readWhole reads a's bytes from src into a buffer of the index's size,
// refusing what does not match that size and crc32.
func readWhole(src io.Reader, a model.Asset) ([]byte, error) {
	data := make([]byte, a.Size)
	_, err := io.ReadFull(src, data)
	if err == nil {
		if n, _ := src.Read(make([]byte, 1)); n > 0 {
			err = errors.New("more bytes than the index says")
		}
	}
	if err == nil && a.HasCRC32 && crc32.ChecksumIEEE(data) != a.CRC32 {
		err = fmt.Errorf("crc32 %08x, the index says %08x", crc32.ChecksumIEEE(data), a.CRC32)
	}
	if err != nil {
		return nil, fmt.Errorf("%w: the pack changed, run burk index", err)
	}
	return data, nil
}

// AssetInfo returns the asset with id, its derived tags, and the owner's tags
// that apply to it; false when the index holds no asset with id.
func (x *Index) AssetInfo(id string) (model.AssetInfo, bool, error) {
	a, ok, err := x.index.Asset(id)
	if err != nil || !ok {
		return model.AssetInfo{}, false, err
	}
	tags, err := x.readTags()
	if err != nil {
		return model.AssetInfo{}, false, err
	}
	packs, err := x.index.Packs()
	if err != nil {
		return model.AssetInfo{}, false, err
	}
	var packName string
	for _, p := range packs {
		if p.Key == a.Pack {
			packName = p.Name
			break
		}
	}
	derived := model.DeriveTags(a.Kind, packName, a.Path, a.Duration, a.Metadata)
	return model.AssetInfo{
		Asset:       a,
		Tags:        assetTags(tags, a),
		PackTags:    inheritedTags(tags, a),
		DerivedTags: derived,
	}, true, nil
}
