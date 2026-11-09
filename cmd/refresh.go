package cmd

import (
	"errors"
	"fmt"

	"burk/domain/model"
	"burk/domain/service"
)

// refreshIndex opens the index and brings it in step with the packs under
// roots (decisions/0004), emptying it first when full.
func refreshIndex(roots []model.Root, full bool) (_ service.Indexed, err error) {
	st, err := openIndex()
	if err != nil {
		return service.Indexed{}, err
	}
	defer func() {
		if cerr := st.Close(); cerr != nil {
			err = errors.Join(err, fmt.Errorf("close the index: %w", cerr))
		}
	}()
	return newIndexService(st).Run(roots, full)
}
