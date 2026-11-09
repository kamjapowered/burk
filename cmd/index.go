package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newIndex builds burk index: every pack under the roots into the index.
func newIndex() *cobra.Command {
	c := &cobra.Command{
		Use:   "index",
		Short: "index every pack under the roots",
		Args:  cobra.NoArgs,
	}
	c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, _ []string) error {
		return errors.New("todo")
	}
	return c
}
