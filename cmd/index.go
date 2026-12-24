package cmd

import (
	"time"

	"github.com/spf13/cobra"

	"burk/domain/model"
	"burk/view/text"
)

// newIndex builds burk index: the refresh every command starts with, saying
// what changed.
func newIndex() *cobra.Command {
	c := &cobra.Command{
		Use:   "index",
		Short: "bring the index in step with the packs under the roots",
		Args:  cobra.NoArgs,
	}
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	full := c.Flags().Bool("full", false, "empty the index first and read every pack again")
	c.RunE = func(c *cobra.Command, _ []string) error {
		start := time.Now()
		paths, err := rootPaths(*root)
		if err != nil {
			return err
		}
		roots, err := model.NewRoots(paths)
		if err != nil {
			return err
		}
		done, err := refreshIndex(roots, *full)
		if err != nil {
			return err
		}
		if err := text.Index(c.OutOrStdout(), done, time.Since(start)); err != nil {
			return err
		}
		if err := text.Unreadable(c.ErrOrStderr(), done.Unreadable); err != nil {
			return err
		}
		return text.Unprobed(c.ErrOrStderr(), done.Unprobed)
	}
	return c
}
