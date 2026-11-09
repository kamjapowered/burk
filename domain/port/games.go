package port

import (
	"errors"
	"io"

	"burk/domain/model"
)

// ErrRefused is under the error of a Game's Write that refuses its file:
// one model.CheckFile refuses, or whose folder resolves outside the assets
// folder. nothing was written.
var ErrRefused = errors.New("write refused")

// Games is the games folder export writes into.
type Games interface {
	// Open returns the game called name, a folder directly in the games
	// folder, or the game folder itself when name is an absolute path. a
	// game that does not exist is an error naming it: burk never creates a
	// game.
	Open(name string) (Game, error)
	// List returns the games in the folder: the names of its folders,
	// sorted, a folder whose name starts with a dot left out. a games
	// folder that does not exist is an error naming it.
	List() ([]string, error)
}

// Game is a game's assets folder: its manifest and the files in it.
type Game interface {
	// Lock holds the game exclusively until unlock is called, so two
	// exports into it at once both land in its manifest. it writes nothing.
	Lock() (unlock func() error, err error)
	// Manifest reads burk.json; false when there is none yet.
	Manifest() (model.Manifest, bool, error)
	// Sums returns the size and crc32 of each of files, slash-separated
	// paths inside assets, that is a file there. one that is not is absent.
	Sums(files []string) (map[string]model.FileSum, error)
	// Write copies r to file, creating its folders, through a temp file
	// beside it that check sees the sum of before it is renamed into place:
	// a write check refuses, or that fails, leaves file as it was. a file
	// model.CheckFile refuses, or whose folder resolves outside the assets
	// folder through a symlink, is refused.
	Write(file string, r io.Reader, check func(model.FileSum) error) error
	// WriteManifest writes burk.json and regenerates burk.md from it.
	WriteManifest(m model.Manifest) error
}

// GamesFolder is a Games that can say where it is: the games folder's
// absolute path, which the export tray's picker shows. Index.GamesFolder
// asks for it; a Games that is not one is shown as no path.
type GamesFolder interface {
	Folder() string
}
