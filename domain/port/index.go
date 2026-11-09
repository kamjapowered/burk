package port

import "burk/domain/model"

// Index is the store of packs and their assets.
type Index interface {
	// ReplacePack replaces the pack's row and all its assets, in one
	// transaction. an id already held by another locator fails it, naming both.
	ReplacePack(p model.Pack, assets []model.Asset) error
}
