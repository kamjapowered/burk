package cmd

import (
	"errors"

	"github.com/spf13/cobra"

	"burk/adapter/gamedir"
	"burk/domain/model"
	"burk/domain/service"
	"burk/view/text"
)

// newExport builds burk export: copy assets, by id, into a game's assets
// folder and record them in its manifest, or with no ids restore what the
// manifest lists. it scans the configured roots: an export must come from
// the packs the manifest's locators name, so it has no --root.
func newExport() *cobra.Command {
	c := &cobra.Command{
		Use:   "export <game> [<id>...]",
		Short: "copy assets into a game, or restore its manifest",
		Args:  cobra.MinimumNArgs(1),
	}
	to := c.Flags().String("to", "", "the folder inside the game's assets to copy into, instead of each kind's")
	dryRun := c.Flags().Bool("dry-run", false, "print the plan and write nothing")
	asJSON := c.Flags().Bool("json", false, "print one json document")
	c.RunE = func(c *cobra.Command, args []string) error {
		req := service.ExportRequest{Game: args[0], IDs: args[1:], To: *to, DryRun: *dryRun}
		if _, err := service.CheckExportArgs(req); err != nil {
			return err
		}
		games, err := gamesPath()
		if err != nil {
			return err
		}
		paths, err := rootPaths("")
		if err != nil {
			return err
		}
		roots, err := model.NewRoots(paths)
		if err != nil {
			return err
		}
		var steps []service.Step
		var exportErr error
		err = refreshThen(c, "", func(x *service.Index) error {
			steps, exportErr = x.WithGames(gamedir.Games(games)).Export(roots, req)
			return nil
		})
		if err != nil {
			return err
		}
		w := c.OutOrStdout()
		switch {
		case *asJSON && (len(steps) > 0 || exportErr == nil):
			err = text.ExportJSON(w, req.Game, req.DryRun, steps)
		case len(steps) > 0:
			err = text.Export(w, steps)
		}
		return errors.Join(exportErr, err)
	}
	return c
}
