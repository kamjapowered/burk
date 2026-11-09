package service

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

// WithTags makes x read and write the owner's tags in tags.
func (x *Index) WithTags(tags port.Tags) *Index {
	return x
}

// Tagged is what burk tag changed: an asset or a pack, the other nil, and
// the words its own key holds after the change, sorted.
type Tagged struct {
	Asset *model.Asset
	Pack  *model.Pack
	Tags  []string
}

// Tag adds words to the tags of the asset whose id is arg, or else of the
// pack whose key or name is arg; with remove, it removes them.
func (x *Index) Tag(arg string, words []string, remove bool) (Tagged, error) {
	return Tagged{}, errors.New("todo")
}
