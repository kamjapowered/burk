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
// thumbnail, or a model's kept one, with Raw.Asset set and nothing to read. the caller closes it.
type Thumb struct {
	Raw
	PNG []byte
}

// Thumb returns the thumbnail of the asset with id, out of its pack under
// roots; false when the index holds no asset with id. a .glb, .fbx or .obj
// has only the one PutThumb kept. one with none, any other asset that is not an
// image, or an image thumbs cannot decode, is model.ErrNoThumb. a
// thumbnail is kept under the asset's crc32 and size; an asset whose crc32
// the index does not hold yet is keyed by the crc32 of its bytes.
func (x *Index) Thumb(roots []model.Root, id string) (Thumb, bool, error) {
	return x.ThumbContext(context.Background(), roots, id)
}

// ThumbContext is Thumb for a request done when ctx is: a thumbnail to make
// waits for one of thumbDecodes turns, and gives its place up when ctx is
// done first. a kept thumbnail never waits.
func (x *Index) ThumbContext(ctx context.Context, roots []model.Root, id string) (Thumb, bool, error) {
	a, ok, err := x.LookupAsset(id)
	if err != nil || !ok {
		return Thumb{}, false, err
	}
	return x.ThumbAsset(ctx, roots, a)
}

// ThumbAsset makes the thumbnail of an asset whose metadata was already read.
func (x *Index) ThumbAsset(ctx context.Context, roots []model.Root, a model.Asset) (Thumb, bool, error) {
	var err error
	if isShotModel(a) {
		return x.modelThumb(roots, a)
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
	png, err := x.thumbs.Thumb(thumbKey(crc, a.Size), a.Path, open)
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

// PutThumb keeps png as the thumbnail of the .glb, .fbx or .obj with id,
// which the browser drew; false when the index holds no asset with id. another
// asset is model.ErrNoThumb. keeping it
// decodes png, so it waits for one of thumbDecodes turns, and gives its place
// up when ctx is done first.
func (x *Index) PutThumb(ctx context.Context, roots []model.Root, id string, png []byte) (bool, error) {
	a, ok, err := x.index.Asset(id)
	if err != nil || !ok {
		return false, err
	}
	if !isShotModel(a) {
		return true, fmt.Errorf("%w: %s is not a .glb, .fbx or .obj", model.ErrNoThumb, a.Locator)
	}
	if len(png) > model.ThumbUploadBytes {
		return true, fmt.Errorf("%w: %d bytes, over %d", model.ErrThumbTooBig, len(png), model.ThumbUploadBytes)
	}
	kept, key, err := x.keptThumb(roots, a)
	if err != nil {
		return true, err
	}
	if x.decodes != nil {
		select {
		case x.decodes <- struct{}{}:
			defer func() { <-x.decodes }()
		case <-ctx.Done():
			return true, ctx.Err()
		}
	}
	if err := kept.Keep(key, png); err != nil {
		return true, fmt.Errorf("keep the thumbnail of %s: %w", a.Locator, err)
	}
	return true, nil
}

// modelThumb is the thumbnail kept for the model a.
func (x *Index) modelThumb(roots []model.Root, a model.Asset) (Thumb, bool, error) {
	kept, key, err := x.keptThumb(roots, a)
	if err != nil {
		return Thumb{}, false, err
	}
	png, ok, err := kept.Kept(key)
	if err != nil {
		return Thumb{}, false, fmt.Errorf("thumb %s: %w", a.Locator, err)
	}
	if !ok {
		return Thumb{}, false, fmt.Errorf("%w: %s: none kept yet", model.ErrNoThumb, a.Locator)
	}
	return Thumb{Raw: Raw{Asset: a}, PNG: png}, true, nil
}

// keptThumb is where the model a's thumbnail is kept, and under which key:
// its crc32 and size, the crc32 of its bytes when the index holds none yet.
func (x *Index) keptThumb(roots []model.Root, a model.Asset) (port.KeptThumbs, string, error) {
	kept, ok := x.thumbs.(port.KeptThumbs)
	if !ok {
		return nil, "", fmt.Errorf("%w: %s: no thumb cache", model.ErrNoThumb, a.Locator)
	}
	crc := a.CRC32
	if !a.HasCRC32 {
		data, err := x.readAsset(roots, a)
		if err != nil {
			return nil, "", fmt.Errorf("read %s: %w", a.Locator, err)
		}
		crc = crc32.ChecksumIEEE(data)
	}
	return kept, thumbKey(crc, a.Size), nil
}

func thumbKey(crc uint32, size int64) string { return fmt.Sprintf("%08x-%d", crc, size) }

// isShotModel says whether a is a model the browser draws thumbnails of.
func isShotModel(a model.Asset) bool {
	ext := strings.ToLower(path.Ext(a.Path))
	return a.Kind == model.KindModel && (ext == ".glb" || ext == ".fbx" || ext == ".obj")
}
