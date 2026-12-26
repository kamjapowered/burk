// Package audio cuts the silence off audio files (decisions/0035). it must
// not import view/ or cmd/.
package audio

import (
	"fmt"
	"math"
	"path"
	"strings"

	"burk/domain/model"
)

// Trimmer is the port.AudioTrimmer over pure go for wav and ffmpeg for the
// rest.
type Trimmer struct {
	// FFmpeg is the ffmpeg to run: a name looked up on PATH, or a path; ""
	// is none.
	FFmpeg string
}

// Trim is port.AudioTrimmer's. a clip that is all silent, or has no silence
// to cut, is returned unchanged.
func (t Trimmer) Trim(name string, data []byte, thresholdDB int) ([]byte, error) {
	if thresholdDB == 0 {
		thresholdDB = model.DefaultAudioTrimDB
	}
	if err := model.CheckAudioTrimDB(thresholdDB); err != nil {
		return nil, fmt.Errorf("trim %s: %w", path.Base(name), err)
	}
	silence := math.Pow(10, float64(thresholdDB)/20)
	var out []byte
	var err error
	switch ext := strings.ToLower(path.Ext(name)); ext {
	case ".wav":
		out, err = trimWAV(data, silence)
	case ".ogg", ".mp3", ".flac":
		out, err = t.trimFFmpeg(ext, data, silence)
	default:
		return data, nil
	}
	if err != nil {
		return nil, fmt.Errorf("trim %s: %w", path.Base(name), err)
	}
	return out, nil
}
