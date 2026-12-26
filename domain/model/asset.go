package model

import (
	"crypto/sha256"
	"encoding/base32"
)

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
	Meta            // what the probe read; zero when it could not
}

// AssetInfo is what burk info shows of an asset: the asset, and the owner's
// tags that apply to it: its own, its pack's and those of the zips its pack
// is nested in, sorted and de-duplicated. PackTags are those of Tags that a
// pack around it holds, which only that pack's tags can remove.
type AssetInfo struct {
	Asset
	Tags        []string
	PackTags    []PackTag
	DerivedTags []string
}

// PackTag is a tag an asset has from a pack around it: the word, and the key
// of the closest pack that holds it.
type PackTag struct {
	Word string
	Pack string
}

// idEncoding is crockford's base32: digits and letters minus i, l, o and u,
// so an id read aloud or retyped cannot mix up 0 and o, or 1 and l.
var idEncoding = base32.NewEncoding("0123456789abcdefghjkmnpqrstvwxyz").WithPadding(base32.NoPadding)

// AssetID returns the id of the asset at locator: the first 10 lower-case
// crockford base32 characters of the locator's sha-256 (decisions/0003).
func AssetID(locator string) string {
	sum := sha256.Sum256([]byte(locator))
	return idEncoding.EncodeToString(sum[:7])[:10]
}

// NewAsset returns the asset at path inside pack, its locator and id derived
// from the pack's key and its kind from its extension.
func NewAsset(pack, path string, size int64) Asset {
	loc := pack + "!/" + path
	return Asset{ID: AssetID(loc), Locator: loc, Pack: pack, Path: path, Kind: KindOf(path), Size: size}
}
