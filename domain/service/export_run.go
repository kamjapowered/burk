package service

import (
	"errors"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strings"

	"burk/domain/model"
	"burk/domain/port"
)

// ExportRequest is one burk export: the game, the ids of the assets to
// export (none restores the game's manifest), the folder inside assets they
// go to ("" is each kind's), each asset's own folder by its id, which takes
// the place of To for it (the export tray's), and whether to only plan it.
type ExportRequest struct {
	Game    string
	IDs     []string
	To      string
	Folders map[string]string
	DryRun  bool
}

// ErrNoGames is what Games and Export answer when no games folder was
// given: config.json names none.
var ErrNoGames = errors.New(`no games folder: add "games": "~/games" to config.json`)

// Games returns the games export can write into: the folders of the games
// folder, by name, sorted.
func (x *Index) Games() ([]string, error) {
	return nil, errors.New("todo")
}

// WithGames makes x export into games.
func (x *Index) WithGames(games port.Games) *Index {
	x.games = games
	return x
}

// Export holds the game's lock for the whole run, plans req and, unless it is a dry run or the plan has a conflict,
// copies each new asset from its pack under roots into the game, then
// writes the manifest with every entry's licence as licences.json says now.
// a conflict refuses the whole export and writes nothing; a dry run still
// returns its steps with the error, so the plan can be shown. a restore whose
// asset is gone from the index restores the rest and then fails naming it.
func (x *Index) Export(roots []model.Root, req ExportRequest) (steps []Step, err error) {
	to, err := CheckExportArgs(req)
	if err != nil {
		return nil, err
	}
	game, err := x.games.Open(req.Game)
	if err != nil {
		return nil, err
	}
	unlock, err := game.Lock()
	if err != nil {
		return nil, err
	}
	defer func() { err = errors.Join(err, unlock()) }()
	m, found, err := game.Manifest()
	if err != nil {
		return nil, err
	}
	if len(req.IDs) == 0 && !found {
		return nil, nil
	}
	selection, gone, err := x.exportSelection(req.IDs, m)
	if err != nil {
		return nil, err
	}
	if err := needFolders(selection, to, m); err != nil {
		return nil, err
	}
	disk, err := game.Sums(candidateFiles(selection, to, m))
	if err != nil {
		return nil, err
	}
	steps = Plan(selection, to, m, disk)
	if err := checkFiles(steps); err != nil {
		return nil, err
	}
	if err := refuseConflicts(steps); err != nil {
		if req.DryRun {
			return steps, err
		}
		return nil, err
	}
	if req.DryRun {
		return steps, goneError(gone)
	}
	// what was copied before a copy failed is still recorded.
	written, err := x.copyNew(roots, game, steps)
	return steps, errors.Join(err, x.writeManifest(game, m, steps, written), goneError(gone))
}

// CheckExportArgs refuses a game that is neither one folder name nor a
// clean absolute path (cmd resolves a path the owner typed to one), and a
// --to that leaves assets, is assets itself, or is one of its reserved files
// (model.CheckFile), and returns --to cleaned. cmd runs it before the
// refresh, Export again.
func CheckExportArgs(req ExportRequest) (string, error) {
	name := fs.ValidPath(req.Game) && !strings.Contains(req.Game, "/") && req.Game != "."
	abs := path.IsAbs(req.Game) && path.Clean(req.Game) == req.Game && req.Game != "/"
	if !name && !abs {
		return "", fmt.Errorf("game %q: want the name of a folder in the games folder, like burk export my-game <id>, or a path to the game folder, like burk export ./my-game <id>", req.Game)
	}
	if req.To == "" {
		return "", nil
	}
	to := path.Clean(req.To)
	if err := model.CheckFile(to); err != nil {
		return "", fmt.Errorf("--to %s: %w: pick another folder inside the game's assets, like --to sfx/ui", req.To, err)
	}
	return to, nil
}

// exportSelection returns the assets of ids, in their order, or else the
// manifest's, with the locators of the manifest's that the index no longer
// holds. an unknown id is an error.
func (x *Index) exportSelection(ids []string, m model.Manifest) (selection []model.Asset, gone []string, err error) {
	if len(ids) > 0 {
		for _, id := range ids {
			a, ok, err := x.index.Asset(id)
			if err != nil {
				return nil, nil, err
			}
			if !ok {
				return nil, nil, fmt.Errorf("no asset %q: find an asset's id with burk search", id)
			}
			selection = append(selection, a)
		}
		return selection, nil, nil
	}
	for _, f := range m.Files {
		loc := f.Pack + "!/" + f.Path
		a, ok, err := x.index.Asset(model.AssetID(loc))
		if err != nil {
			return nil, nil, err
		}
		if !ok {
			gone = append(gone, loc)
			continue
		}
		selection = append(selection, a)
	}
	return selection, gone, nil
}

// needFolders refuses an asset with no default folder, archive or other,
// that is not in the manifest yet and has no --to.
func needFolders(selection []model.Asset, to string, m model.Manifest) error {
	if to != "" {
		return nil
	}
	in := map[string]bool{}
	for _, f := range m.Files {
		in[f.Pack+"!/"+f.Path] = true
	}
	for _, a := range selection {
		if !in[a.Locator] && KindFolder(a.Kind) == "" {
			return fmt.Errorf("%s %s is of kind %s, which has no default folder: give --to <folder>", a.ID, a.Locator, a.Kind)
		}
	}
	return nil
}

// candidateFiles are the files Plan may compare: every manifest file, and
// each asset's target.
func candidateFiles(selection []model.Asset, to string, m model.Manifest) []string {
	var files []string
	for _, f := range m.Files {
		files = append(files, f.File)
	}
	for _, a := range selection {
		files = append(files, target(a, to))
	}
	slices.Sort(files)
	return slices.Compact(files)
}

// checkFiles refuses the whole plan when a step's file could leave the
// game's assets folder or replace one of its reserved files: an entry named
// .. in a zip, a hand-edited manifest.
func checkFiles(steps []Step) error {
	for _, s := range steps {
		if err := model.CheckFile(s.File); err != nil {
			return fmt.Errorf("export refused, nothing written: %s %s: %w", s.Asset.ID, s.Asset.Locator, err)
		}
	}
	return nil
}

// refuseConflicts returns an error naming every conflict; nil when there is
// none.
func refuseConflicts(steps []Step) error {
	var lines []string
	for _, s := range steps {
		switch {
		case s.Outcome == OutcomeConflict && s.Owner != "":
			lines = append(lines, fmt.Sprintf("  %s: already holds %s, not %s", s.File, s.Owner, s.Asset.Locator))
		case s.Outcome == OutcomeConflict:
			lines = append(lines, fmt.Sprintf("  %s: %s would replace a file burk did not export", s.File, s.Asset.Locator))
		}
	}
	if len(lines) == 0 {
		return nil
	}
	return fmt.Errorf("export refused, nothing written:\n%s\ngive --to <folder> to put the assets elsewhere", strings.Join(lines, "\n"))
}

// goneError names the manifest's assets the index no longer holds; nil
// when there is none.
func goneError(gone []string) error {
	if len(gone) == 0 {
		return nil
	}
	return fmt.Errorf("not restored, gone from the index: %s: is its root in config.json? find it again with burk search",
		strings.Join(gone, ", "))
}
