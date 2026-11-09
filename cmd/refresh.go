package cmd

import (
	"errors"
	"fmt"
	"time"

	"github.com/spf13/cobra"

	"burk/adapter/packfs"
	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
	"burk/view/text"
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

// withIndex opens the index, calls fn with the index use case over it, the
// licence confirmations and the tags, and closes it.
func withIndex(fn func(*service.Index) error) error {
	return withIndexOver(packfs.Opener{}, fn)
}

// withIndexOver is withIndex, the packs opened through open.
func withIndexOver(open port.Opener, fn func(*service.Index) error) (err error) {
	st, err := openIndex()
	if err != nil {
		return err
	}
	defer func() {
		if cerr := st.Close(); cerr != nil {
			err = errors.Join(err, fmt.Errorf("close the index: %w", cerr))
		}
	}()
	licences, err := newLicences()
	if err != nil {
		return err
	}
	tags, err := newTags()
	if err != nil {
		return err
	}
	return fn(newIndexServiceOver(open, st).WithLicences(licences).WithTags(tags))
}

// refreshThen refreshes the index from the roots of flagRoot, calls fn with
// the index use case, and says on stderr what the refresh changed, if it
// changed anything.
func refreshThen(c *cobra.Command, flagRoot string, fn func(*service.Index) error) error {
	start := time.Now()
	paths, err := rootPaths(flagRoot)
	if err != nil {
		return err
	}
	roots, err := model.NewRoots(paths)
	if err != nil {
		return err
	}
	var done service.Indexed
	err = withIndex(func(x *service.Index) error {
		if done, err = x.Run(roots, false); err != nil {
			return err
		}
		return fn(x)
	})
	if err != nil {
		return err
	}
	if done.Wrote() {
		return text.Index(c.ErrOrStderr(), done, time.Since(start))
	}
	return nil
}
