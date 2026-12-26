package model

import "errors"

// Query is a search: assets whose name, folders or pack name hold every
// term, of one kind and in one pack when those are set, at most Limit of them.
type Query struct {
	Terms []Term
	Kind  Kind     // "" is every kind
	Pack  string   // a pack's key, with the zips nested in it; "" is every pack
	Tags  []string // only assets holding every one of these tags; empty is every asset
	Limit int
	After string // the Next of the page before: this page starts after it; "" is the first page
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

// Page is what a search returns: its hits, how many assets matched in all,
// how many of each kind matched with the query's kind ignored, and where
// the page after it starts.
type Page struct {
	Hits      []Hit
	Total     int
	Counts    map[Kind]int   // by kind, every filter but the kind applied; a kind none matched is absent
	TagCounts map[string]int // by non-kind tag, every filter applied; a tag none matched is absent
	Next      string         // the cursor of the page after this one, opaque; "" when this is the last
}

// ErrStaleCursor is a search's error when its After came from a page of the
// index before it changed: the order has moved under it, so the search
// starts again from its first page.
var ErrStaleCursor = errors.New("stale cursor")

// ErrBadCursor is a search's error when its After is no cursor a page gave:
// the asker's mistake, not the index's.
var ErrBadCursor = errors.New("bad cursor")
