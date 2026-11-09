package service

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

// WithCache makes Raw keep the entries it reads, decompressed, in cache.
func (x *Index) WithCache(cache port.Cache) *Index {
	x.cache = cache
	return x
}

// Raw is an asset and its bytes, as its pack holds them.
type Raw struct {
	Asset model.Asset
	Data  []byte
}

// Raw returns the asset with id and its bytes, read out of its pack under
// roots, nested zips included; false when the index holds no asset with id.
func (x *Index) Raw(roots []model.Root, id string) (Raw, bool, error) {
	return Raw{}, false, errors.New("todo")
}

// AssetInfo returns the asset with id and the owner's tags that apply to it;
// false when the index holds no asset with id.
func (x *Index) AssetInfo(id string) (model.AssetInfo, bool, error) {
	return model.AssetInfo{}, false, errors.New("todo")
}
