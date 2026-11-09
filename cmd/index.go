package cmd

import (
	"errors"
	"fmt"
	"time"

	"github.com/spf13/cobra"

	"burk/domain/model"
	"burk/view/text"
)

// newIndex builds burk index: every pack under the roots into the index.
func newIndex() *cobra.Command {
	c := &cobra.Command{
		Use:   "index",
		Short: "index every pack under the roots",
		Args:  cobra.NoArgs,
	}
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, _ []string) (err error) {
		start := time.Now()
		paths, err := rootPaths(*root)
		if err != nil {
			return err
		}
		roots, err := model.NewRoots(paths)
		if err != nil {
			return err
		}
		st, err := openIndex()
		if err != nil {
			return err
		}
		defer func() {
			if cerr := st.Close(); cerr != nil {
				err = errors.Join(err, fmt.Errorf("close the index: %w", cerr))
			}
		}()
		done, err := newIndexService(st).Run(roots)
		if err != nil {
			return err
		}
		return text.Index(c.OutOrStdout(), done, time.Since(start))
	}
	return c
}
