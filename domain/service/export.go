package service

import "burk/domain/model"

// Outcome is what export does with one asset.
type Outcome string

// The outcomes: copied, left as it is, or refused.
const (
	OutcomeNew      Outcome = "new"
	OutcomeThere    Outcome = "already there"
	OutcomeConflict Outcome = "conflict"
)

// Step is one asset of an export's plan.
type Step struct {
	Outcome Outcome
	Asset   model.Asset
	File    string // where it goes: slash-separated, inside the game's assets folder
	// Owner is a conflict's: the locator of the asset the manifest gives
	// File to; "" when the file there is not one burk exported.
	Owner string
}

// Plan returns what exporting selection does, one step per asset, in the
// selection's order: given the game's manifest m and disk, the size and crc32
// of each file in its assets folder, by its path there. to is the folder
// inside assets every asset goes to; "" is its kind's default.
func Plan(selection []model.Asset, to string, m model.Manifest, disk map[string]model.FileSum) []Step {
	return nil
}
