package port

import "burk/domain/model"

// Licences is where the owner's licence confirmations are kept, by pack key.
// it lives outside the index, so it survives a deleted cache (decisions/0002).
type Licences interface {
	// Read returns every confirmation; none when nothing was confirmed yet.
	Read() (map[string]model.Licence, error)
	// Update reads every confirmation, lets change edit them, and writes
	// them back, as one step no other Update interleaves with. a change
	// that fails writes nothing.
	Update(change func(licences map[string]model.Licence) error) error
}
