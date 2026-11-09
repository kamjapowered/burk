package cmd

import (
	"errors"

	"github.com/spf13/cobra"

	"burk/domain/model"
	"burk/domain/service"
	"burk/view/text"
)

// newLicence builds burk licence: the owner confirms a pack's licence file,
// or that it has none, in licences.json.
func newLicence() *cobra.Command {
	c := &cobra.Command{
		Use:   "licence <pack> --file <path> | --none",
		Short: "confirm a pack's licence",
		Args:  cobra.ExactArgs(1),
	}
	file := c.Flags().String("file", "", "the file inside the pack that holds its licence")
	none := c.Flags().Bool("none", false, "the pack has no licence file")
	label := c.Flags().String("label", "", "a label for the licence: CC0, itch.io personal + commercial")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		switch {
		case *file != "" && *none:
			return errors.New("--file and --none together: give one")
		case *file == "" && !*none:
			return errors.New("give --file <path> or --none: run burk info " + args[0] + " to see its candidates")
		}
		l := model.Licence{File: *file, Label: *label}
		var p model.Pack
		err := refreshThen(c, *root, func(x *service.Index) (err error) {
			p, err = x.Confirm(args[0], l)
			return err
		})
		if err != nil {
			return err
		}
		return text.Licence(c.OutOrStdout(), p.Key, l)
	}
	return c
}
