package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newPackRename builds burk pack-rename: what the owner recorded of a pack
// moves to its new key.
func newPackRename() *cobra.Command {
	c := &cobra.Command{
		Use:   "pack-rename <old-key> <new-key>",
		Short: "move a pack's licences, tags and shortlist items to a new key",
		Args:  cobra.ExactArgs(2),
	}
	c.Flags().Bool("dry-run", false, "count what would move, write nothing")
	c.Flags().Bool("json", false, "print one json document")
	c.RunE = func(*cobra.Command, []string) error { return errors.New("not implemented") }
	return c
}
