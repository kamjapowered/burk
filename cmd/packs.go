package cmd

import (
	"github.com/spf13/cobra"

	"burk/domain/model"
	"burk/domain/service"
	"burk/view/text"
)

// newPacks builds burk packs: every pack the index holds after a refresh,
// nested zips included.
func newPacks() *cobra.Command {
	c := &cobra.Command{
		Use:   "packs",
		Short: "list the packs under the roots",
		Args:  cobra.NoArgs,
	}
	asJSON := c.Flags().Bool("json", false, "print one json document")
	unlicensed := c.Flags().Bool("unlicensed", false, "list only the packs whose licence is not confirmed")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, _ []string) error {
		var packs []model.Pack
		err := refreshThen(c, *root, func(x *service.Index) (err error) {
			if *unlicensed {
				packs, err = x.Unlicensed()
			} else {
				packs, err = x.Packs()
			}
			return err
		})
		if err != nil {
			return err
		}
		if *asJSON {
			return text.PacksJSON(c.OutOrStdout(), packs)
		}
		return text.Packs(c.OutOrStdout(), packs)
	}
	return c
}
