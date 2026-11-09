package port

// Tags is where the owner's tags are kept: words by locator (an asset) or
// pack key (every asset in it). it lives outside the index, so it survives a
// deleted cache (decisions/0002, decisions/0011).
type Tags interface {
	// Read returns every key's words; none when nothing was tagged yet.
	Read() (map[string][]string, error)
	// Update reads every key's words, lets change edit them, and writes
	// them back, as one step no other Update interleaves with. a change
	// that fails writes nothing.
	Update(change func(tags map[string][]string) error) error
}
