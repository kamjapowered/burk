// Package service holds burk's use cases. It imports only the stdlib and
// domain, and reaches the adapters through domain/port.
package service

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

// Index lists every pack under the roots, nested zips included, into the
// index.
type Index struct {
	open  port.Opener
	index port.Index
}

// NewIndex returns the index use case over open and index.
func NewIndex(open port.Opener, index port.Index) *Index {
	return &Index{open: open, index: index}
}

// Indexed counts what a run wrote.
type Indexed struct {
	Packs  int
	Assets int
}

// Run indexes every pack under roots.
func (x *Index) Run(roots []model.Root) (Indexed, error) {
	return Indexed{}, errors.New("todo")
}
