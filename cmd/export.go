package cmd

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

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
	trim := c.Flags().Bool("trim", false, "cut leading and trailing silence off audio assets; unset, strip_audio_silence in config.json says")
	trimDB := c.Flags().Int("trim-db", model.DefaultAudioTrimDB, "silence threshold in dB (-50, -40, -36, -30); unset, audio_trim_db in config.json says")
	c.RunE = func(c *cobra.Command, args []string) error {
		if err := model.CheckAudioTrimDB(*trimDB); err != nil {
			return fmt.Errorf("--trim-db: %w", err)
		}
		game, games, err := gameFolder(args[0])
		if err != nil {
			return err
		}
		req := service.ExportRequest{Game: game, IDs: args[1:], To: *to, DryRun: *dryRun, Trim: *trim}
		if _, err := service.CheckExportArgs(req); err != nil {
			return err
		}
		cfg, err := readConfig()
		if err != nil {
			return err
		}
		if !c.Flags().Changed("trim") {
			req.Trim = cfg.StripAudioSilence
		}
		req.TrimDB = cfg.AudioTrimDB
		if c.Flags().Changed("trim-db") {
			req.TrimDB = *trimDB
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

// gameFolder returns how export names the game arg and the games folder to
// look it up in. a path (it holds a / or is .) is the game folder itself:
// ~ expanded, then absolute against the working folder, and needs no games
// folder. anything else is a name in the config's games folder.
func gameFolder(arg string) (game, games string, err error) {
	if !strings.Contains(arg, "/") && arg != "." {
		games, err = gamesPath()
		return arg, games, err
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", "", fmt.Errorf("find the home folder: %w", err)
	}
	abs, err := filepath.Abs(expandHome(arg, home))
	if err != nil {
		return "", "", fmt.Errorf("resolve game %s: %w", arg, err)
	}
	return abs, "", nil
}
