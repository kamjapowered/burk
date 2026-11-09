package cmd

import (
	"github.com/spf13/cobra"

	"burk/domain/service"
	"burk/view/text"
)

// newTag builds burk tag: the owner adds words to an asset or a whole pack
// in tags.json, or removes them, after a refresh.
func newTag() *cobra.Command {
	c := &cobra.Command{
		Use:   "tag <id|pack> <word>... [--remove]",
		Short: "tag an asset or a pack with your own words",
		Long: "tag adds words to the asset with that id, or to every asset of the pack " +
			"with that key or name, in tags.json. a word is letters and digits, " +
			"lower-cased; burk search finds it like a word of the name.",
		Args: cobra.MinimumNArgs(1),
	}
	remove := c.Flags().Bool("remove", false, "remove the words instead")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		var done service.Tagged
		err := refreshThen(c, *root, func(x *service.Index) (err error) {
			done, err = x.Tag(args[0], args[1:], *remove)
			return err
		})
		if err != nil {
			return err
		}
		return text.Tagged(c.OutOrStdout(), done)
	}
	return c
}
