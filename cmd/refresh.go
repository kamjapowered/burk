package cmd

import (
	"errors"
	"fmt"

	"burk/domain/model"
	"burk/domain/service"
)

// refreshIndex opens the index and brings it in step with the packs under
// roots (decisions/0004), emptying it first when full.
func refreshIndex(roots []model.Root, full bool) (done service.Indexed, err error) {
	err = withIndex(func(x *service.Index) error {
		done, err = x.Run(roots, full)
		return err
	})
	return done, err
}

// withIndex opens the index, calls fn with the index use case over it, and
// closes it.
func withIndex(fn func(*service.Index) error) (err error) {
	st, err := openIndex()
	if err != nil {
		return err
	}
	defer func() {
		if cerr := st.Close(); cerr != nil {
			err = errors.Join(err, fmt.Errorf("close the index: %w", cerr))
		}
	}()
	return fn(newIndexService(st))
}
