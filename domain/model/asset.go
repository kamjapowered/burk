package model

// Asset is a file in a pack, one row of the index.
type Asset struct {
	ID       string // AssetID(Locator)
	Locator  string // the pack key, !/, the path inside the pack
	Pack     string // the pack's key
	Path     string // slash-separated, inside the pack
	Kind     Kind
	Size     int64  // bytes, uncompressed
	CRC32    uint32 // from the zip's table of contents
	HasCRC32 bool   // false while a loose file's crc32 is unknown
}

// AssetID returns the id of the asset at locator: the first 10 base32
// characters of the locator's sha-256 (decisions/0003).
func AssetID(locator string) string {
	return ""
}
