package service

import (
	"errors"
	"fmt"
	"io/fs"
	"maps"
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
	// Trim cuts the silence off the audio assets it copies.
	Trim bool
}

// ErrNoGames is what Games and Export answer when no games folder was
// given: config.json names none.
var ErrNoGames = errors.New(`no games folder: add "games": "~/games" to config.json`)

// the kinds of Export's errors, for errors.Is, so the browser's api can
// answer each with its status; the message stays the error's own.
var (
	ErrNoGame     = errors.New("no such game")          // the game folder does not exist
	ErrNoAsset    = errors.New("no such asset")         // an id the index does not hold
	ErrRefused    = errors.New("export refused")        // a game, folder or file the rules refuse
	ErrConflicted = errors.New("export has a conflict") // a target that is another's
)

// kindError is err under kind for errors.Is, its message err's alone.
type kindError struct{ kind, err error }

func (e kindError) Error() string   { return e.err.Error() }
func (e kindError) Unwrap() []error { return []error{e.kind, e.err} }

// as puts err under kind; nil stays nil.
func as(kind, err error) error {
	if err == nil {
		return nil
	}
	return kindError{kind, err}
}

// Games returns the games export can write into: the folders of the games
// folder, by name, sorted.
func (x *Index) Games() ([]string, error) {
	if x.games == nil {
		return nil, ErrNoGames
	}
	return x.games.List()
}

// GamesFolder is where the games folder is, for the game picker to show:
// "" when there is none, or its Games does not say (port.GamesFolder).
func (x *Index) GamesFolder() string {
	if f, ok := x.games.(port.GamesFolder); ok {
		return f.Folder()
	}
	return ""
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
	to, folders, err := checkExport(req)
	if err != nil {
		return nil, err
	}
	if x.games == nil {
		return nil, ErrNoGames
	}
	game, err := x.games.Open(req.Game)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, as(ErrNoGame, err)
	}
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
	if err := needFolders(selection, to, folders, m); err != nil {
		return nil, as(ErrRefused, err)
	}
	disk, err := game.Sums(candidateFiles(selection, to, folders, m))
	if err != nil {
		return nil, err
	}
	steps = PlanFolders(selection, to, folders, m, disk)
	if err := checkFiles(steps); err != nil {
		return nil, as(ErrRefused, err)
	}
	if err := as(ErrConflicted, refuseConflicts(steps)); err != nil {
		if req.DryRun {
			return steps, err
		}
		return nil, err
	}
	if req.DryRun {
		return steps, goneError(gone)
	}
	// what was copied before a copy failed is still recorded; when nothing
	// was, the manifest is left as it was.
	written, err := x.copyNew(roots, game, steps)
	if errors.Is(err, port.ErrRefused) {
		err = as(ErrRefused, err)
	}
	if err != nil && len(written) == 0 {
		return steps, errors.Join(err, goneError(gone))
	}
	return steps, errors.Join(err, x.writeManifest(game, m, steps, written), goneError(gone))
}

// CheckExportArgs refuses a game that is neither one folder name nor a
// clean absolute path (cmd resolves a path the owner typed to one), and a
// --to, or an asset's own folder, that leaves assets, is assets itself, or
// is one of its reserved files (model.CheckFile), and returns --to cleaned.
// cmd runs it before the refresh, Export again.
func CheckExportArgs(req ExportRequest) (string, error) {
	to, _, err := checkExport(req)
	return to, err
}

// checkExport is CheckExportArgs, returning each asset's folder cleaned
// too, an empty one left out.
func checkExport(req ExportRequest) (to string, folders map[string]string, err error) {
	name := fs.ValidPath(req.Game) && !strings.Contains(req.Game, "/") && req.Game != "."
	abs := path.IsAbs(req.Game) && path.Clean(req.Game) == req.Game && req.Game != "/"
	if !name && !abs || strings.ContainsRune(req.Game, 0) {
		return "", nil, as(ErrRefused, fmt.Errorf("game %q: want the name of a folder in the games folder, like burk export my-game <id>, or a path to the game folder, like burk export ./my-game <id>", req.Game))
	}
	if req.To != "" {
		to = path.Clean(req.To)
		if err := model.CheckFile(to); err != nil {
			return "", nil, as(ErrRefused, fmt.Errorf("--to %s: %w: pick another folder inside the game's assets, like --to sfx/ui", req.To, err))
		}
	}
	for _, id := range slices.Sorted(maps.Keys(req.Folders)) {
		folder := req.Folders[id]
		if folder == "" {
			continue
		}
		clean := path.Clean(folder)
		if err := model.CheckFile(clean); err != nil {
			return "", nil, as(ErrRefused, fmt.Errorf("export refused: %s folder %q: %w: pick another folder inside the game's assets, like sfx/ui", id, folder, err))
		}
		if folders == nil {
			folders = map[string]string{}
		}
		folders[id] = clean
	}
	return to, folders, nil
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
				return nil, nil, as(ErrNoAsset, fmt.Errorf("no asset %q: find an asset's id with burk search", id))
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
// that is not in the manifest yet and has no --to and no folder of its own.
func needFolders(selection []model.Asset, to string, folders map[string]string, m model.Manifest) error {
	in := map[string]bool{}
	for _, f := range m.Files {
		in[f.Pack+"!/"+f.Path] = true
	}
	for _, a := range selection {
		if !in[a.Locator] && folderOf(a, to, folders) == "" && KindFolder(a.Kind) == "" {
			return fmt.Errorf("%s %s is of kind %s, which has no default folder: give --to <folder>", a.ID, a.Locator, a.Kind)
		}
	}
	return nil
}

// candidateFiles are the files Plan may compare: every manifest file, and
// each asset's target.
func candidateFiles(selection []model.Asset, to string, folders map[string]string, m model.Manifest) []string {
	var files []string
	for _, f := range m.Files {
		files = append(files, f.File)
	}
	for _, a := range selection {
		files = append(files, target(a, folderOf(a, to, folders)))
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
