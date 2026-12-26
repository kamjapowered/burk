// Package cmd holds the commands, their flags and the wiring. It is the only
// package that imports cobra or reads the environment.
package cmd

import (
	"fmt"
	"io"

	"github.com/spf13/cobra"
)

// Execute runs burk with args, writing to stdout and stderr.
func Execute(version string, args []string, stdout, stderr io.Writer) error {
	root := newRoot(version)
	root.SetArgs(args)
	root.SetOut(stdout)
	root.SetErr(stderr)
	return root.Execute()
}

// newRoot builds the burk command. alone, it prints its help.
func newRoot(version string) *cobra.Command {
	root := &cobra.Command{
		Use:   "burk",
		Short: "explore asset packs and export assets into a game",
		Long: "burk indexes the asset packs under its roots, zipped or loose, and " +
			"exports assets into a game.",
		Version: version,
		Args:    noCommand,
		// cobra leaves usage out of the help of a root that cannot run.
		RunE: func(c *cobra.Command, _ []string) error { return c.Help() },
		// errors are printed once, by main. usage errors carry their own hint.
		SilenceErrors: true,
		SilenceUsage:  true,
	}
	root.SetVersionTemplate("burk {{.Version}}\n")
	root.AddCommand(newPacks())
	root.AddCommand(newIndex())
	root.AddCommand(newSearch())
	root.AddCommand(newInfo())
	root.AddCommand(newLicence())
	root.AddCommand(newTag())
	root.AddCommand(newShortlist())
	root.AddCommand(newExport())
	root.AddCommand(newDiff())
	root.AddCommand(newPackRename())
	root.AddCommand(newServe())
	root.SetFlagErrorFunc(func(c *cobra.Command, err error) error {
		return fmt.Errorf("%w: run %s --help", err, c.CommandPath())
	})
	return root
}

// noCommand refuses an argument the root does not know as a command.
func noCommand(c *cobra.Command, args []string) error {
	if len(args) > 0 {
		return fmt.Errorf("unknown command %q: run %s --help", args[0], c.CommandPath())
	}
	return nil
}
