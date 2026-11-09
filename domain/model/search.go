package model

// Hit is an asset a search found, with its pack's name.
type Hit struct {
	Asset
	PackName string
}

// Page is what a search returns: its hits, and how many assets matched in
// all.
type Page struct {
	Hits  []Hit
	Total int
}
