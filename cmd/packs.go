package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newPacks builds burk packs: every pack under the roots.
func newPacks() *cobra.Command {
	c := &cobra.Command{
		Use:   "packs",
		Short: "list the packs under the roots",
		Args:  cobra.NoArgs,
		RunE: func(c *cobra.Command, _ []string) error {
			return errors.New("todo")
		},
	}
	c.Flags().Bool("json", false, "print one json document")
	c.Flags().String("root", "", "scan this folder instead of the configured roots")
	return c
}
