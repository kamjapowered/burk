package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newInfo builds burk info: what the index knows of an asset, by id, or of a
// pack, by key or name, after a refresh.
func newInfo() *cobra.Command {
	c := &cobra.Command{
		Use:   "info <id|pack>",
		Short: "show an asset or a pack",
		Args:  cobra.ExactArgs(1),
	}
	c.Flags().Bool("json", false, "print one json document")
	c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		return errors.New("todo")
	}
	return c
}
