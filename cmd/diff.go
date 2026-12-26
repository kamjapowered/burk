package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newDiff builds burk diff: what differs between two packs.
func newDiff() *cobra.Command {
	c := &cobra.Command{
		Use:   "diff <old-pack> <new-pack>",
		Short: "list the files added, removed and changed between two packs",
		Args:  cobra.ExactArgs(2),
	}
	c.Flags().Bool("json", false, "print one json document")
	c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(*cobra.Command, []string) error { return errors.New("not implemented") }
	return c
}
