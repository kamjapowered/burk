package cmd

import (
	"github.com/spf13/cobra"

	"burk/domain/model"
	"burk/domain/service"
	"burk/view/text"
)

// newSearch builds burk search: the assets whose name, folders, pack name or
// tags hold every term, or every asset with none, after a refresh.
func newSearch() *cobra.Command {
	c := &cobra.Command{
		Use:   "search [terms]",
		Short: "find assets by name, folder, pack name and tag",
		Long: "search finds the assets whose name, folders, pack name or tags hold every " +
			"word of terms. _ and - split words; a trailing * makes a word a prefix: door*. " +
			"with no terms and no --tag it lists every asset, by pack, then path.",
	}
	kind := c.Flags().String("type", "", "only assets with this tab tag or archive")
	pack := c.Flags().String("pack", "", "only assets of this pack, by name or key")
	tags := c.Flags().StringArray("tag", nil, "only assets holding this tag (repeatable, AND); alone, every one of them")
	limit := c.Flags().Int("limit", 50, "print at most this many hits")
	after := c.Flags().String("after", "", "start after this cursor: the next of the --json page before")
	asJSON := c.Flags().Bool("json", false, "print one json document")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		q, err := service.NewQuery(args, *kind, *tags, *limit)
		if err != nil {
			return err
		}
		q.After = *after
		var page model.Page
		err = refreshThen(c, *root, func(x *service.Index) (err error) {
			page, err = x.Search(q, *pack)
			return err
		})
		if err != nil {
			return err
		}
		if *asJSON {
			return text.SearchJSON(c.OutOrStdout(), page)
		}
		return text.Search(c.OutOrStdout(), page)
	}
	return c
}
