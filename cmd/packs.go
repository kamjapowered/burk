package cmd

import (
	"time"

	"github.com/spf13/cobra"

	"burk/domain/model"
	"burk/domain/service"
	"burk/view/text"
)

// newPacks builds burk packs: every pack the index holds after a refresh,
// nested zips included.
func newPacks() *cobra.Command {
	c := &cobra.Command{
		Use:   "packs",
		Short: "list the packs under the roots",
		Args:  cobra.NoArgs,
	}
	asJSON := c.Flags().Bool("json", false, "print one json document")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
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
		var done service.Indexed
		var packs []model.Pack
		err = withIndex(func(x *service.Index) error {
			if done, err = x.Run(roots, false); err != nil {
				return err
			}
			packs, err = x.Packs()
			return err
		})
		if err != nil {
			return err
		}
		if done.Wrote() {
			if err := text.Index(c.ErrOrStderr(), done, time.Since(start)); err != nil {
				return err
			}
		}
		if *asJSON {
			return text.PacksJSON(c.OutOrStdout(), packs)
		}
		return text.Packs(c.OutOrStdout(), packs)
	}
	return c
}
