package port

// AudioTrimmer cuts the leading and trailing silence off an audio file.
type AudioTrimmer interface {
	// Trim returns data, the bytes of the file called name, with its silence
	// cut and its format kept. name's extension says the format; a file that
	// is not audio is returned unchanged. thresholdDB accepts -50, -40, -36,
	// or -30 (0 selects the -40 dB default); any other value returns an error.
	Trim(name string, data []byte, thresholdDB int) ([]byte, error)
}
