package cmd

import (
	"fmt"

	"github.com/spf13/cobra"

	"burk/domain/model"
	"burk/domain/service"
	"burk/view/text"
)

// newShortlist builds burk shortlist and its subcommands.
func newShortlist() *cobra.Command {
	c := &cobra.Command{
		Use:   "shortlist",
		Short: "audition candidate assets",
		Args:  noCommand,
		RunE:  func(c *cobra.Command, _ []string) error { return c.Help() },
	}
	c.AddCommand(newShortlistCreate(), newShortlistList(), newShortlistShow(),
		newShortlistDecide(), newShortlistClose())
	return c
}

// newShortlistCreate builds burk shortlist create, which refreshes first.
func newShortlistCreate() *cobra.Command {
	c := &cobra.Command{
		Use:   "create <name> <id>...",
		Short: "create a shortlist",
		Args:  hintHelp(cobra.MinimumNArgs(1)),
	}
	note := c.Flags().String("note", "", "what the shortlist is for")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		err := refreshThen(c, *root, func(x *service.Index) error {
			return x.CreateShortlist(args[0], args[1:], *note)
		})
		if err != nil {
			return err
		}
		return text.ShortlistDone(c.OutOrStdout(), args[0], "created")
	}
	return c
}

// newShortlistList builds burk shortlist list, which needs no index.
func newShortlistList() *cobra.Command {
	c := &cobra.Command{Use: "list", Short: "list the shortlists", Args: hintHelp(cobra.NoArgs)}
	all := c.Flags().Bool("all", false, "closed ones too")
	asJSON := c.Flags().Bool("json", false, "print one json document")
	c.RunE = func(c *cobra.Command, _ []string) error {
		x, err := shortlistService()
		if err != nil {
			return err
		}
		lists, err := x.Shortlists(*all)
		if err != nil {
			return err
		}
		if *asJSON {
			return text.ShortlistsJSON(c.OutOrStdout(), lists)
		}
		return text.Shortlists(c.OutOrStdout(), lists)
	}
	return c
}

// newShortlistShow builds burk shortlist show, which refreshes first.
func newShortlistShow() *cobra.Command {
	c := &cobra.Command{Use: "show <name>", Short: "show a shortlist", Args: hintHelp(cobra.ExactArgs(1))}
	asJSON := c.Flags().Bool("json", false, "print one json document")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		var d model.ShortlistDetail
		err := refreshThen(c, *root, func(x *service.Index) (err error) {
			d, err = x.Shortlist(args[0])
			return err
		})
		if err != nil {
			return err
		}
		if *asJSON {
			return text.ShortlistDetailJSON(c.OutOrStdout(), d)
		}
		return text.ShortlistDetail(c.OutOrStdout(), d)
	}
	return c
}

// newShortlistDecide builds burk shortlist decide, which needs no index.
func newShortlistDecide() *cobra.Command {
	c := &cobra.Command{Use: "decide <name>", Short: "pick, reject or reset items", Args: hintHelp(cobra.ExactArgs(1))}
	var d model.Decisions
	c.Flags().StringSliceVar(&d.Pick, "pick", nil, "ids to pick")
	c.Flags().StringSliceVar(&d.Reject, "reject", nil, "ids to reject")
	c.Flags().StringSliceVar(&d.Reset, "reset", nil, "ids to reset to pending")
	c.RunE = func(c *cobra.Command, args []string) error {
		x, err := shortlistService()
		if err != nil {
			return err
		}
		if err := x.DecideShortlist(args[0], d); err != nil {
			return err
		}
		return text.ShortlistDone(c.OutOrStdout(), args[0], "decided")
	}
	return c
}

// newShortlistClose builds burk shortlist close, which needs no index.
func newShortlistClose() *cobra.Command {
	c := &cobra.Command{Use: "close <name>", Short: "close a shortlist", Args: hintHelp(cobra.ExactArgs(1))}
	c.RunE = func(c *cobra.Command, args []string) error {
		x, err := shortlistService()
		if err != nil {
			return err
		}
		if err := x.CloseShortlist(args[0]); err != nil {
			return err
		}
		return text.ShortlistDone(c.OutOrStdout(), args[0], "closed")
	}
	return c
}

// hintHelp makes a refusal of check say what to run next.
func hintHelp(check cobra.PositionalArgs) cobra.PositionalArgs {
	return func(c *cobra.Command, args []string) error {
		if err := check(c, args); err != nil {
			return fmt.Errorf("%w: run %s --help", err, c.CommandPath())
		}
		return nil
	}
}
