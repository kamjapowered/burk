package model

// PackRename is what renaming a pack's key moved, or would move.
type PackRename struct {
	Old    string
	New    string
	DryRun bool
	// how many entries moved: keys of licences.json and of tags.json, and
	// items of shortlists.json.
	Licences   int
	Tags       int
	Shortlists int
}
