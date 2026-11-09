package model

// Query is a search: assets whose name, folders or pack name hold every
// term, of one kind and in one pack when those are set, at most Limit of them.
type Query struct {
	Terms []Term
	Kind  Kind   // "" is every kind
	Pack  string // a pack's key, with the zips nested in it; "" is every pack
	Tag   string // only assets the owner gave this word; "" is every asset
	Limit int
}

// Term is one word of a query. a prefix term matches the words it starts.
type Term struct {
	Word   string // letters and digits only
	Prefix bool
}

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
