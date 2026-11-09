package service

import (
	"bytes"
	"context"
	"fmt"
	"hash/crc32"
	"io"
	"path"
	"strings"

	"burk/domain/model"
	"burk/domain/port"
)

// thumbDecodes is how many thumbnails are made at once: a decode holds the
// whole image, up to the thumb cache's budget, so six tiles at once must not
// hold six.
const thumbDecodes = 2

// WithThumbs makes Thumb scale large images with thumbs, which keeps them.
func (x *Index) WithThumbs(thumbs port.Thumbs) *Index {
	x.thumbs = thumbs
	x.decodes = make(chan struct{}, thumbDecodes)
	return x
}

// Thumb is what a tile shows of an image: the image itself (Raw) when it
// is vector or both its sides are within model.ThumbSide, else PNG, its
// thumbnail, with Raw.Asset set and nothing to read. the caller closes it.
type Thumb struct {
	Raw
	PNG []byte
}

// Thumb returns the thumbnail of the asset with id, out of its pack under
// roots; false when the index holds no asset with id. an asset that is not
// an image, or an image thumbs cannot decode, is model.ErrNoThumb. a
// thumbnail is kept under the asset's crc32 and size; an asset whose crc32
// the index does not hold yet is keyed by the crc32 of its bytes.
func (x *Index) Thumb(roots []model.Root, id string) (Thumb, bool, error) {
	return x.ThumbContext(context.Background(), roots, id)
}

// ThumbContext is Thumb for a request done when ctx is: a thumbnail to make
// waits for one of thumbDecodes turns, and gives its place up when ctx is
// done first. a kept thumbnail never waits.
func (x *Index) ThumbContext(ctx context.Context, roots []model.Root, id string) (Thumb, bool, error) {
	a, ok, err := x.index.Asset(id)
	if err != nil || !ok {
		return Thumb{}, false, err
	}
	if a.Kind != model.KindImage {
		return Thumb{}, false, fmt.Errorf("%w: %s is %s, not an image", model.ErrNoThumb, a.Locator, a.Kind)
	}
	if isOwnThumb(a) {
		r, err := x.rawOf(roots, a)
		if err != nil {
			return Thumb{}, false, err
		}
		return Thumb{Raw: r}, true, nil
	}
	if x.thumbs == nil {
		return Thumb{}, false, fmt.Errorf("%w: %s: no thumb cache", model.ErrNoThumb, a.Locator)
	}
	// a thumbnail is made once and kept, so its source skips the raw cache.
	var data []byte
	crc := a.CRC32
	if !a.HasCRC32 {
		if data, err = x.readAsset(roots, a); err != nil {
			return Thumb{}, false, fmt.Errorf("read %s: %w", a.Locator, err)
		}
		crc = crc32.ChecksumIEEE(data)
	}
	// the thumb cache opens the source only to make the thumbnail: the turn
	// is taken there, once the source is read (reading holds little and
	// waits on the pack), and given back once the thumbnail is made.
	turn := false
	defer func() {
		if turn {
			<-x.decodes
		}
	}()
	open := func() (io.ReadCloser, error) {
		if data == nil {
			var err error
			if data, err = x.readAsset(roots, a); err != nil {
				return nil, err
			}
		}
		select {
		case x.decodes <- struct{}{}:
			turn = true
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		return io.NopCloser(bytes.NewReader(data)), nil
	}
	png, err := x.thumbs.Thumb(fmt.Sprintf("%08x-%d", crc, a.Size), a.Path, open)
	if err != nil {
		return Thumb{}, false, fmt.Errorf("thumb %s: %w", a.Locator, err)
	}
	return Thumb{Raw: Raw{Asset: a}, PNG: png}, true, nil
}

// isOwnThumb says whether image a is served as its own thumbnail: an svg,
// which scales itself, or both sides known and within model.ThumbSide.
func isOwnThumb(a model.Asset) bool {
	if strings.ToLower(path.Ext(a.Path)) == ".svg" {
		return true
	}
	return a.Width > 0 && a.Height > 0 && a.Width <= model.ThumbSide && a.Height <= model.ThumbSide
}
