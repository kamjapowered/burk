package service

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

// WithThumbs makes Thumb scale large images with thumbs, which keeps them.
func (x *Index) WithThumbs(thumbs port.Thumbs) *Index {
	x.thumbs = thumbs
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
	return Thumb{}, false, errors.New("todo")
}
