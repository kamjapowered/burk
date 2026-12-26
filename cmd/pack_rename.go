package cmd

import (
	"github.com/spf13/cobra"

	"burk/view/text"
)

// newPackRename builds burk pack-rename: what the owner recorded of a pack
// moves to its new key.
func newPackRename() *cobra.Command {
	c := &cobra.Command{
		Use:   "pack-rename <old-key> <new-key>",
		Short: "move a pack's licences, tags and shortlist items to a new key",
		Long: "pack-rename moves what licences.json, tags.json and shortlists.json hold " +
			"of a pack, and of the zips in it, to a new key. no pack is read or changed.",
		Args: cobra.ExactArgs(2),
	}
	dryRun := c.Flags().Bool("dry-run", false, "count what would move, write nothing")
	asJSON := c.Flags().Bool("json", false, "print one json document")
	c.RunE = func(c *cobra.Command, args []string) error {
		x, err := renameService()
		if err != nil {
			return err
		}
		done, err := x.RenamePack(args[0], args[1], *dryRun)
		if err != nil {
			return err
		}
		if *asJSON {
			return text.PackRenameJSON(c.OutOrStdout(), done)
		}
		return text.PackRename(c.OutOrStdout(), done)
	}
	return c
}
