// Package audio cuts the silence off audio files (decisions/0035). it must
// not import view/ or cmd/.
package audio

import "errors"

// Trimmer is the port.AudioTrimmer over pure go for wav and ffmpeg for the
// rest.
type Trimmer struct {
	// FFmpeg is the ffmpeg to run: a name looked up on PATH, or a path; ""
	// is none.
	FFmpeg string
}

// Trim is port.AudioTrimmer's.
func (t Trimmer) Trim(name string, data []byte) ([]byte, error) {
	return nil, errors.New("not implemented")
}
