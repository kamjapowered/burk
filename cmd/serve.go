package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newServe builds burk serve: the browser's interface on a loopback address,
// after a refresh (decisions/0007).
func newServe() *cobra.Command {
	c := &cobra.Command{
		Use:   "serve",
		Short: "browse the packs in the browser, on this machine only",
		Args:  cobra.NoArgs,
	}
	c.Flags().String("addr", "", "listen on this loopback address")
	c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, _ []string) error {
		return errors.New("todo")
	}
	return c
}
