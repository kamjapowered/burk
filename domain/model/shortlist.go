package model

import (
	"fmt"
	"strings"
	"time"
)

// ShortlistStatus is what the owner decided of a shortlist item.
type ShortlistStatus string

// the statuses an item can have.
const (
	StatusPending  ShortlistStatus = "pending"
	StatusPicked   ShortlistStatus = "picked"
	StatusRejected ShortlistStatus = "rejected"
)

// Valid says whether s is one of the statuses.
func (s ShortlistStatus) Valid() bool {
	return s == StatusPending || s == StatusPicked || s == StatusRejected
}

// ShortlistItem is a candidate as stored: by locator, never by id.
type ShortlistItem struct {
	Locator string
	Status  ShortlistStatus
}

// Shortlist is a named list of candidates, in order. its name is its key in
// shortlists.json.
type Shortlist struct {
	Note      string
	CreatedAt time.Time
	Closed    bool
	Items     []ShortlistItem
}

// ShortlistSummary is a shortlist as burk shortlist list shows it.
type ShortlistSummary struct {
	Name      string
	Note      string
	CreatedAt time.Time
	Closed    bool
	Picked    int
	Rejected  int
	Pending   int
}

// ShortlistEntry is an item with the id computed from its locator, and its
// asset, nil when the index does not hold it.
type ShortlistEntry struct {
	ShortlistItem
	ID    string
	Asset *Asset
}

// ShortlistDetail is a shortlist as burk shortlist show shows it.
type ShortlistDetail struct {
	Name      string
	Note      string
	CreatedAt time.Time
	Closed    bool
	Entries   []ShortlistEntry
}

// Decisions are the ids of items to pick, reject and reset to pending.
type Decisions struct {
	Pick   []string
	Reject []string
	Reset  []string
}

// ShortlistName checks that name can name a shortlist.
func ShortlistName(name string) error {
	const first = "abcdefghijklmnopqrstuvwxyz0123456789"
	if name == "" || !strings.ContainsRune(first, rune(name[0])) || strings.Trim(name, first+"_-") != "" {
		return fmt.Errorf("%q is not a shortlist name: use lower-case letters, digits, - and _, "+
			"starting with a letter or a digit", name)
	}
	return nil
}
