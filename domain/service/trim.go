package service

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

// WithTrimmer makes x cut audio silence through trimmer.
func (x *Index) WithTrimmer(trimmer port.AudioTrimmer) *Index {
	x.trimmer = trimmer
	return x
}

// TrimmedRaw is RawAsset with the asset's silence cut.
func (x *Index) TrimmedRaw(roots []model.Root, a model.Asset) (Raw, error) {
	return Raw{}, errors.New("not implemented")
}
