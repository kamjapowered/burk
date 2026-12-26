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
// roots (decisions/0004), replacing it whole when full.
func refreshIndex(roots []model.Root, full bool) (done service.Indexed, err error) {
	err = withIndex(roots, func(x *service.Index) error {
		done, err = x.Run(roots, full)
		return err
	})
	return done, err
}

// withIndex opens the index of roots, calls fn with the index use case over it, the
// licence confirmations, the tags and the shortlists, and closes it.
func withIndex(roots []model.Root, fn func(*service.Index) error) error {
	return withIndexOver(packfs.Opener{}, roots, fn)
}

// withIndexOver is withIndex, the packs opened through open.
func withIndexOver(open port.Opener, roots []model.Root, fn func(*service.Index) error) (err error) {
	st, err := openIndex(roots)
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
	shortlists, err := newShortlists()
	if err != nil {
		return err
	}
	config, err := configFile()
	if err != nil {
		return err
	}
	x := newIndexServiceOver(open, st).WithLicences(licences).WithTags(tags).WithShortlists(shortlists)
	return fn(x.WithHideDotfiles(func() (bool, error) {
		settings, err := settingsFile(config).Read()
		return settings.HideDotfiles, err
	}))
}

// refreshThen refreshes the index from the roots of flagRoot, calls fn with
// the index use case, and says on stderr which packs the refresh could not
// read and what it changed, if it changed anything.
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
	err = withIndex(roots, func(x *service.Index) error {
		if done, err = x.Run(roots, false); err != nil {
			return err
		}
		if err := text.Unreadable(c.ErrOrStderr(), done.Unreadable); err != nil {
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
