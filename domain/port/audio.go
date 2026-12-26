package port

// AudioTrimmer cuts the leading and trailing silence off an audio file.
type AudioTrimmer interface {
	// Trim returns data, the bytes of the file called name, with its silence
	// cut and its format kept. name's extension says the format; a file that
	// is not audio is returned unchanged.
	Trim(name string, data []byte, thresholdDB int) ([]byte, error)
}
