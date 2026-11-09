package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newSearch builds burk search: the assets whose name, folders or pack name
// hold every term, after a refresh.
func newSearch() *cobra.Command {
	c := &cobra.Command{
		Use:   "search <terms>",
		Short: "find assets by name, folder and pack name",
	}
	c.Flags().String("type", "", "only assets of this kind")
	c.Flags().String("pack", "", "only assets of this pack, by name or key")
	c.Flags().Int("limit", 50, "print at most this many hits")
	c.Flags().Bool("json", false, "print one json document")
	c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		return errors.New("todo")
	}
	return c
}
