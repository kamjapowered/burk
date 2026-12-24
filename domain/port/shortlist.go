package port

import "burk/domain/model"

// Shortlists is where the owner's shortlists are kept, by name. it lives
// outside the index, so it survives a deleted cache (decisions/0002).
type Shortlists interface {
	// Read returns every shortlist; none when none was created yet.
	Read() (map[string]model.Shortlist, error)
	// Update reads every shortlist, lets change edit them, and writes them
	// back, as one step no other Update interleaves with. a change that
	// fails writes nothing.
	Update(change func(shortlists map[string]model.Shortlist) error) error
}
