package port

import "io"

// Thumbs makes thumbnails of images and keeps them, by key, on disk.
type Thumbs interface {
	// Thumb returns the png thumbnail kept under key; else it reads the
	// image called name (its extension says the format) from what open
	// returns, scales it nearest-neighbour to fit model.ThumbSide, keeps it
	// under key and returns it. open is called at most once per thumbnail
	// made, and thumbs of one key at once share one. an image it cannot
	// decode, or one whose header declares too many pixels, is an error
	// wrapping model.ErrNoThumb, and nothing is kept.
	Thumb(key, name string, open func() (io.ReadCloser, error)) ([]byte, error)
}
