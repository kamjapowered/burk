package cmd

import (
	"github.com/spf13/cobra"

	"burk/domain/service"
	"burk/view/text"
)

// newInfo builds burk info: what the index knows of an asset, by id, or of a
// pack, by key or name, after a refresh.
func newInfo() *cobra.Command {
	c := &cobra.Command{
		Use:   "info <id|pack>",
		Short: "show an asset or a pack",
		Args:  cobra.ExactArgs(1),
	}
	asJSON := c.Flags().Bool("json", false, "print one json document")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		var found service.Found
		err := refreshThen(c, *root, func(x *service.Index) (err error) {
			found, err = x.Info(args[0])
			return err
		})
		if err != nil {
			return err
		}
		w := c.OutOrStdout()
		switch {
		case found.Asset != nil && *asJSON:
			return text.AssetJSON(w, *found.Asset)
		case found.Asset != nil:
			return text.Asset(w, *found.Asset)
		case *asJSON:
			return text.PackInfoJSON(w, *found.Pack)
		}
		return text.PackInfo(w, *found.Pack)
	}
	return c
}
