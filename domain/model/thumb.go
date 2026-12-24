package model

import "errors"

// ThumbSide is the most pixels a thumbnail has on either side: an image
// whose sides are both within it is its own thumbnail.
const ThumbSide = 256

// ErrNoThumb is the error for an asset that has no thumbnail: not an image,
// or an image that cannot be decoded or is too large to decode.
var ErrNoThumb = errors.New("no thumbnail")

// ThumbUploadBytes is the most a thumbnail handed to burk may weigh.
const ThumbUploadBytes = 2 << 20

// ErrBadThumb is the error for a thumbnail handed to burk that is not a
// whole png, ErrThumbTooBig for one over ThumbUploadBytes.
var (
	ErrBadThumb    = errors.New("not a thumbnail")
	ErrThumbTooBig = errors.New("thumbnail too large")
)
