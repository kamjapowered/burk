package http

// the json shapes the browser reads. view/ui/src/api.ts mirrors each one,
// field by field, as an interface of the same name (contract_test.go).

// Asset is an asset, in a search's hits and from /api/assets/{id}. what is
// unknown is left out.
type Asset struct {
	ID         string   `json:"id"`
	Kind       string   `json:"kind"`
	Pack       string   `json:"pack"`                // the pack's key
	PackName   string   `json:"pack_name,omitempty"` // in a search's hits
	Path       string   `json:"path"`
	Size       int64    `json:"size"`
	CRC32      string   `json:"crc32,omitempty"` // 8 hex digits
	Width      int      `json:"width,omitempty"`
	Height     int      `json:"height,omitempty"`
	DurationMS int64    `json:"duration_ms,omitempty"`
	Tags       []string `json:"tags,omitempty"` // from /api/assets/{id}: its own and its packs'
	// PackTags are those of Tags a pack around it holds, from
	// /api/assets/{id}: the asset's page cannot remove them.
	PackTags []PackTag `json:"pack_tags,omitempty"`
}

// PackTag is a tag an asset has from a pack around it: the word and the
// closest pack's key.
type PackTag struct {
	Tag  string `json:"tag"`
	Pack string `json:"pack"`
}

// SearchResult is /api/search's answer: the hits of one page, how many
// assets matched in all, and the cursor that asks for the next page as
// after=; left out on the last page.
type SearchResult struct {
	Total int     `json:"total"`
	Hits  []Asset `json:"hits"`
	Next  string  `json:"next,omitempty"`
}

// Pack is a pack, in /api/packs: its key, what --pack and pack= take, and
// its name.
type Pack struct {
	Key  string `json:"key"`
	Name string `json:"name"`
}

// ErrorBody is every error's answer, with a 4xx or 5xx status.
type ErrorBody struct {
	Error string `json:"error"`
}

// TagEdit is PUT /api/tags's request: burk tag <id> <word>... on the asset
// with id, --remove when remove. its answer is the Asset, as
// /api/assets/{id} answers it after the edit.
type TagEdit struct {
	ID     string   `json:"id"`
	Words  []string `json:"words"`
	Remove bool     `json:"remove,omitempty"`
}
