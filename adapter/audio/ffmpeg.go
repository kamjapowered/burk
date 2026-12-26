package audio

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
)

// trimFFmpeg returns data, a file with extension ext, with its silence cut.
// ffmpeg decodes it to a wav, where the sound is found by the same rule as a
// wav's, and then encodes only those samples of the original again.
func (t Trimmer) trimFFmpeg(ext string, data []byte, silence float64) ([]byte, error) {
	bin, err := exec.LookPath(t.FFmpeg)
	if err != nil {
		return nil, fmt.Errorf("install ffmpeg to trim %s: %w", ext, err)
	}
	dir, err := os.MkdirTemp("", "burk-trim-")
	if err != nil {
		return nil, fmt.Errorf("create a temporary folder: %w", err)
	}
	defer os.RemoveAll(dir)
	// files, not pipes: a flac's length and an mp3's seek table are written
	// back into the header at the end.
	in, decoded, out := filepath.Join(dir, "in"+ext), filepath.Join(dir, "decoded.wav"), filepath.Join(dir, "out"+ext)
	if err := os.WriteFile(in, data, 0o600); err != nil {
		return nil, err
	}
	// the extension's demuxer and local files only: a playlist named .mp3 must
	// not make ffmpeg open what it points at.
	input := []string{"-protocol_whitelist", "file,pipe", "-f", ext[1:], "-i", in, "-map", "0:a:0"}
	// float, not 16-bit: rounding would move samples across the threshold.
	if _, err := run(bin, append(slices.Clone(input), "-c:a", "pcm_f32le", decoded)...); err != nil {
		return nil, fmt.Errorf("decode: %w", err)
	}
	pcm, err := os.ReadFile(decoded)
	if err != nil {
		return nil, err
	}
	w, err := parseWAV(pcm)
	if err != nil {
		return nil, fmt.Errorf("decode: %w", err)
	}
	from, to, ok := w.sound(silence)
	if !ok || from == 0 && to == len(w.data)/w.align {
		return data, nil
	}
	encoder, err := encoderOf(bin, ext, data)
	if err != nil {
		return nil, err
	}
	args := append(slices.Clone(input),
		"-af", fmt.Sprintf("atrim=start_sample=%d:end_sample=%d,asetpts=PTS-STARTPTS", from, to))
	args = append(args, encoder...)
	// bitexact: the same clip is the same bytes each time, so restoring a
	// manifest gives the file it records.
	args = append(args, "-fflags", "+bitexact", "-flags:a", "+bitexact", out)
	if _, err := run(bin, args...); err != nil {
		return nil, fmt.Errorf("encode: %w", err)
	}
	return os.ReadFile(out)
}

// encoderOf returns the ffmpeg arguments that encode data, a file with
// extension ext, as it was.
func encoderOf(bin, ext string, data []byte) ([]string, error) {
	switch ext {
	case ".flac":
		return []string{"-c:a", "flac"}, nil
	case ".mp3":
		return []string{"-c:a", "libmp3lame", "-q:a", "2"}, nil
	}
	opus := []string{"-c:a", "libopus", "-b:a", "128k"}
	channels, vorbis := vorbisChannels(data)
	if !vorbis {
		return opus, nil
	}
	encoders, err := run(bin, "-encoders")
	if err != nil {
		return nil, fmt.Errorf("list the encoders: %w", err)
	}
	// a decoder drops the padding of the last block only when a page ends
	// before it, so a short clip must not be a single page.
	pages := []string{"-page_duration", "20000"}
	switch {
	case bytes.Contains(encoders, []byte(" libvorbis ")):
		return append(pages, "-c:a", "libvorbis", "-q:a", "6"), nil
	case channels == 2:
		// ffmpeg's own encoder, which it calls experimental, takes stereo only.
		return append(pages, "-c:a", "vorbis", "-strict", "-2", "-q:a", "6"), nil
	}
	// opus, in the same container, takes the channels vorbis cannot.
	return opus, nil
}

// vorbisChannels returns the channels an ogg's vorbis header gives; false
// when it holds another codec.
func vorbisChannels(ogg []byte) (int, bool) {
	// the identification header opens the first page: \x01vorbis, a 4-byte
	// version, the channels.
	head := ogg[:min(len(ogg), 4096)]
	at := bytes.Index(head, []byte("\x01vorbis"))
	if at < 0 || at+11 >= len(head) {
		return 0, false
	}
	return int(head[at+11]), true
}

// run runs ffmpeg with args and returns what it prints; its error says what
// ffmpeg said.
func run(bin string, args ...string) ([]byte, error) {
	var out, errOut bytes.Buffer
	c := exec.Command(bin, append([]string{"-hide_banner", "-loglevel", "error", "-nostdin", "-y"}, args...)...)
	c.Stdout, c.Stderr = &out, &errOut
	if err := c.Run(); err != nil {
		if said := strings.TrimSpace(errOut.String()); said != "" {
			err = errors.Join(err, errors.New(said))
		}
		return nil, fmt.Errorf("ffmpeg: %w", err)
	}
	return out.Bytes(), nil
}
