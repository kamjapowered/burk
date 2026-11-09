package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newLicence builds burk licence: the owner confirms a pack's licence file,
// or that it has none, in licences.json.
func newLicence() *cobra.Command {
	c := &cobra.Command{
		Use:   "licence <pack> --file <path> | --none",
		Short: "confirm a pack's licence",
		Args:  cobra.ExactArgs(1),
	}
	c.Flags().String("file", "", "the file inside the pack that holds its licence")
	c.Flags().Bool("none", false, "the pack has no licence file")
	c.Flags().String("label", "", "a label for the licence: CC0, itch.io personal + commercial")
	c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		return errors.New("todo")
	}
	return c
}
