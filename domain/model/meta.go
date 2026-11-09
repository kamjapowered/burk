package model

import "time"

// Meta is what the probe reads from a file's header: an image's size in
// pixels or a sound's length. zero is unknown.
type Meta struct {
	Width    int
	Height   int
	Duration time.Duration
}
