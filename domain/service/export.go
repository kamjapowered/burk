package service

import (
	"path"

	"burk/domain/model"
)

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
	// File to, Asset's own when it was exported in the other mode (Trimmed);
	// "" when the file there is not one burk exported.
	Owner string
	// Trimmed is whether Asset goes there with its silence cut.
	Trimmed bool
}

// KindFolder is the folder inside a game's assets an asset of kind k goes
// to when no --to is given; "" for a kind that has none.
func KindFolder(k model.Kind) string {
	switch k {
	case model.KindImage:
		return "images"
	case model.KindAudio:
		return "audio"
	case model.KindVideo:
		return "videos"
	case model.KindFont:
		return "fonts"
	case model.KindModel:
		return "models"
	}
	return ""
}

// target is where a goes when the manifest does not hold it: to, or else
// its kind's folder, then its base name. it is joined, not cleaned, so an
// entry named .. stays visible to model.CheckFile instead of climbing out.
func target(a model.Asset, to string) string {
	dir := to
	if dir == "" {
		dir = KindFolder(a.Kind)
	}
	base := path.Base(a.Path)
	if dir == "" {
		return base
	}
	return dir + "/" + base
}

// Plan returns what exporting selection does, one step per asset, in the
// selection's order: given the game's manifest m and disk, the size and crc32
// of each file in its assets folder, by its path there. to is the folder
// inside assets every asset goes to; "" is its kind's default.
//
// an asset the manifest holds stays at its file, whatever to says: already
// there when the file matches the manifest's size and crc32, new again when
// it is missing or changed. any other asset is new at its target, already
// there when a file identical to the index's crc32 is there, and a conflict when the target is another asset's, in the
// manifest or earlier in the selection, or holds a different file.
func Plan(selection []model.Asset, to string, m model.Manifest, disk map[string]model.FileSum) []Step {
	return PlanFolders(selection, to, nil, m, disk)
}

// PlanFolders is Plan, each asset of selection whose id folders holds
// going to that folder instead of to. an asset the manifest holds stays at
// its file, whatever its folder says, as with to. nil folders is Plan.
func PlanFolders(selection []model.Asset, to string, folders map[string]string, m model.Manifest, disk map[string]model.FileSum) []Step {
	return PlanTrimmed(selection, to, folders, nil, nil, m, disk)
}

// PlanTrimmed is PlanFolders, each asset whose locator trimmed holds going
// with its silence cut. an asset the manifest holds in the other mode is a
// conflict while its file is there, whatever the file holds, and new when it
// is not. sums is what trimming gives, by locator, for the assets whose
// target holds a file the manifest does not: already there when it is that
// file, a conflict when it is another or sums does not say.
func PlanTrimmed(selection []model.Asset, to string, folders map[string]string, trimmed map[string]bool, sums map[string]model.FileSum, m model.Manifest, disk map[string]model.FileSum) []Step {
	byLocator := map[string]model.ManifestFile{} // manifest: locator → entry
	byFile := map[string]string{}                // manifest: file → locator
	for _, f := range m.Files {
		loc := f.Pack + "!/" + f.Path
		byLocator[loc] = f
		byFile[f.File] = loc
	}
	claimed := map[string]string{} // this plan: file → locator
	seen := map[string]bool{}
	var steps []Step
	for _, a := range selection {
		if seen[a.Locator] {
			continue
		}
		seen[a.Locator] = true
		want, known := sumOfAsset(a), a.HasCRC32
		if trimmed[a.Locator] {
			want, known = sums[a.Locator]
		}
		there := func(sum model.FileSum) bool { return known && sum == want }
		steps = append(steps, planOne(a, folderOf(a, to, folders), trimmed[a.Locator], there, byLocator, byFile, claimed, disk))
	}
	return steps
}

// folderOf is the folder a goes to when the manifest does not hold it: its
// own in folders, or else to.
func folderOf(a model.Asset, to string, folders map[string]string) string {
	if f := folders[a.ID]; f != "" {
		return f
	}
	return to
}

// planOne is Plan's step for a, claiming its file unless it is a conflict.
// there says whether a file the manifest does not hold is what a's export
// would write.
func planOne(a model.Asset, to string, trimmed bool, there func(model.FileSum) bool, byLocator map[string]model.ManifestFile, byFile, claimed map[string]string, disk map[string]model.FileSum) Step {
	s := Step{Asset: a, Trimmed: trimmed}
	if f, ok := byLocator[a.Locator]; ok {
		s.File = f.File
		sum, onDisk := disk[f.File]
		switch {
		case onDisk && f.Trimmed != trimmed:
			s.Outcome, s.Owner = OutcomeConflict, a.Locator
		case onDisk && sum == (model.FileSum{Size: f.Size, CRC32: f.CRC32}):
			s.Outcome = OutcomeThere
		default:
			s.Outcome = OutcomeNew
		}
		claimed[f.File] = a.Locator
		return s
	}
	s.File = target(a, to)
	if owner, ok := claimed[s.File]; ok {
		s.Outcome, s.Owner = OutcomeConflict, owner
		return s
	}
	if owner, ok := byFile[s.File]; ok {
		s.Outcome, s.Owner = OutcomeConflict, owner
		return s
	}
	sum, onDisk := disk[s.File]
	switch {
	case !onDisk:
		s.Outcome = OutcomeNew
	case there(sum):
		s.Outcome = OutcomeThere
	default:
		s.Outcome = OutcomeConflict
		return s
	}
	claimed[s.File] = a.Locator
	return s
}

// sumOfAsset is the size and crc32 a file holding a has.
func sumOfAsset(a model.Asset) model.FileSum {
	return model.FileSum{Size: a.Size, CRC32: a.CRC32}
}
