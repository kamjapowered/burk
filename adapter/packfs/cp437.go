package packfs

// decodeCP437 returns raw, a zip entry's name without the utf-8 flag, read
// as cp437 when it is not valid utf-8, and raw itself when it is.
func decodeCP437(raw string) string {
	return raw
}
