package cmd

import (
	"errors"

	"github.com/spf13/cobra"
)

// newShortlist builds burk shortlist and its subcommands.
func newShortlist() *cobra.Command {
	c := &cobra.Command{Use: "shortlist", Short: "audition candidate assets"}
	stub := func(use, short string) *cobra.Command {
		s := &cobra.Command{Use: use, Short: short}
		s.RunE = func(*cobra.Command, []string) error { return errors.New("not implemented") }
		c.AddCommand(s)
		return s
	}
	create := stub("create <name> <id>...", "create a shortlist")
	create.Flags().String("note", "", "what the shortlist is for")
	create.Flags().String("root", "", "scan this folder instead of the configured roots")
	list := stub("list", "list the shortlists")
	list.Flags().Bool("all", false, "closed ones too")
	list.Flags().Bool("json", false, "print one json document")
	show := stub("show <name>", "show a shortlist")
	show.Flags().Bool("json", false, "print one json document")
	show.Flags().String("root", "", "scan this folder instead of the configured roots")
	decide := stub("decide <name>", "pick, reject or reset items")
	decide.Flags().StringSlice("pick", nil, "ids to pick")
	decide.Flags().StringSlice("reject", nil, "ids to reject")
	decide.Flags().StringSlice("reset", nil, "ids to reset to pending")
	stub("close <name>", "close a shortlist")
	return c
}
