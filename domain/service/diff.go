package service

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

// Diff compares the files of an old pack and a new one by path, size and
// crc32.
func Diff(old, new []port.Entry) (model.PackDiff, error) {
	return model.PackDiff{}, errors.New("not implemented")
}
