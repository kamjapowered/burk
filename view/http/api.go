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
	PackTags    []PackTag `json:"pack_tags,omitempty"`
	DerivedTags []string  `json:"derived_tags,omitempty"` // from /api/assets/{id}: derived from kind, metadata, path and pack
}

// PackTag is a tag an asset has from a pack around it: the word and the
// closest pack's key.
type PackTag struct {
	Tag  string `json:"tag"`
	Pack string `json:"pack"`
}

// SearchResult is /api/search's answer: the hits of one page, how many
// assets matched in all, how many of each kind matched with kind= ignored
// (every kind, 0 included: the kind tabs), and the cursor that asks for the
// next page as after=; left out on the last page.
type SearchResult struct {
	Total     int            `json:"total"`
	Counts    map[string]int `json:"counts"`
	TagCounts map[string]int `json:"tag_counts,omitempty"`
	Hits      []Asset        `json:"hits"`
	Next      string         `json:"next,omitempty"`
}

// Pack is what names a pack: its key, what --pack and pack= take, its name,
// and how many assets it holds itself (a zip nested in it counts its own).
type Pack struct {
	Key    string `json:"key"`
	Name   string `json:"name"`
	Assets int    `json:"assets"`
	Error  string `json:"error,omitempty"` // why it could not be read
}

// PackRow is a pack in /api/packs, all a row of the packs view shows: a
// Pack's fields, its size, its assets counted by kind, its licence, null
// until confirmed, and up to 4 of its own assets, images first, by path.
type PackRow struct {
	Key     string         `json:"key"`
	Name    string         `json:"name"`
	Assets  int            `json:"assets"`
	Size    int64          `json:"size"`
	Kinds   map[string]int `json:"kinds"`
	Licence *Licence       `json:"licence"`
	Samples []PackSample   `json:"samples"`
	Error   string         `json:"error,omitempty"` // why it could not be read
}

// PackSample is one of a pack's own assets, for its thumbnail.
type PackSample struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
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

// PackInfo is /api/packs/{key}'s answer, and that of a pack's edits: burk
// info <pack> --json's pack, field by field, and ids: the id of the asset
// at each file its licence and candidates name, so the page opens it
// through /raw/<id>. its licence is null until confirmed; the candidates
// are there only while it is not.
type PackInfo struct {
	Key        string            `json:"key"`
	Name       string            `json:"name"`
	Kind       string            `json:"kind"`
	Size       int64             `json:"size"`
	Assets     int               `json:"assets"`
	Kinds      map[string]int    `json:"kinds"`
	Tags       []string          `json:"tags"`
	Licence    *Licence          `json:"licence"`
	Candidates *[]string         `json:"candidates,omitempty"`
	IDs        map[string]string `json:"ids"`
	Error      string            `json:"error,omitempty"` // why it could not be read
}

// Licence is a pack's confirmed licence: the file inside the pack, or none
// true, and the label when there is one. it is also PUT
// /api/packs/{key}/licence's request: burk licence <pack> --file <file>, or
// --none, with --label.
type Licence struct {
	File  string `json:"file,omitempty"`
	None  bool   `json:"none,omitempty"`
	Label string `json:"label,omitempty"`
}

// PackTagEdit is PUT /api/packs/{key}/tags's request: burk tag <pack>
// <word>... on the pack with key, --remove when remove. its answer is the
// PackInfo after the edit.
type PackTagEdit struct {
	Words  []string `json:"words"`
	Remove bool     `json:"remove,omitempty"`
}

// Games is GET /api/games's answer: the games folder, absolute, and the
// games in it by name, sorted: the export tray's game picker.
type Games struct {
	Folder string   `json:"folder"`
	Games  []string `json:"games"`
}

// ExportRequest is POST /api/export's request: burk export <game> <id>...,
// --dry-run when dry_run. game is a name in the games folder, never a path.
// each item is an asset and its folder inside the game's assets, which
// --to would give; left out, its kind's.
type ExportRequest struct {
	Game   string       `json:"game"`
	Items  []ExportItem `json:"items"`
	DryRun bool         `json:"dry_run,omitempty"`
	// Trim is burk export --trim.
	Trim   bool `json:"trim,omitempty"`
	TrimDB *int `json:"trim_db,omitempty"`
}

// ExportItem is one asset of an ExportRequest: its id, and its folder.
type ExportItem struct {
	ID string `json:"id"`
	To string `json:"to,omitempty"`
}

// ExportPlan is POST /api/export's answer: burk export --json's document,
// the plan, as it was run, or as it would run when dry_run.
type ExportPlan struct {
	Game   string       `json:"game"`
	DryRun bool         `json:"dry_run"`
	Steps  []ExportStep `json:"steps"`
}

// ExportStep is one asset of an ExportPlan: new, already there or
// conflict, the file inside the game's assets, the asset, and for a
// conflict the locator of the asset the manifest gives the file to.
type ExportStep struct {
	Outcome string `json:"outcome"`
	File    string `json:"file"`
	ID      string `json:"id"`
	Pack    string `json:"pack"`
	Path    string `json:"path"`
	Owner   string `json:"owner,omitempty"`
}

// ThumbUpload is PUT /api/thumbs/{id}'s request: the thumbnail the browser
// drew of a .glb, .fbx or .obj, a png as base64.
type ThumbUpload struct {
	PNG string `json:"png"`
}

// ShortlistSummary describes a shortlist in the list response.
type ShortlistSummary struct {
	Name      string `json:"name"`
	Note      string `json:"note,omitempty"`
	CreatedAt string `json:"created_at"`
	Closed    bool   `json:"closed"`
	Picked    int    `json:"picked"`
	Rejected  int    `json:"rejected"`
	Pending   int    `json:"pending"`
}

// ShortlistItem is one asset of a shortlist, its decision status, and its
// resolved asset metadata when present in the index.
type ShortlistItem struct {
	ID      string `json:"id"`
	Locator string `json:"locator"`
	Status  string `json:"status"`
	Asset   *Asset `json:"asset,omitempty"`
	Missing bool   `json:"missing,omitempty"`
}

// ShortlistDetail is a named shortlist with its note, state, and ordered items.
type ShortlistDetail struct {
	Name      string          `json:"name"`
	Note      string          `json:"note,omitempty"`
	CreatedAt string          `json:"created_at"`
	Closed    bool            `json:"closed"`
	Items     []ShortlistItem `json:"items"`
}

// ShortlistsResponse is the body of GET /api/shortlists.
type ShortlistsResponse struct {
	Shortlists []ShortlistSummary `json:"shortlists"`
}

// ShortlistResponse is the body of GET /api/shortlists/{name} and shortlist mutations.
type ShortlistResponse struct {
	Shortlist ShortlistDetail `json:"shortlist"`
}

// ShortlistDecision is the body of PUT /api/shortlists/{name}/decide.
type ShortlistDecision struct {
	Pick   []string `json:"pick"`
	Reject []string `json:"reject"`
	Reset  []string `json:"reset"`
}

// Settings is config.json as written: GET /api/settings's answer, and PUT
// /api/settings's request and answer. theme is system, dark or light in an
// answer; a request may leave it out for system, strip_audio_silence for
// false, hide_dotfiles for true and audio_trim_db for -40. All are present in answers.
type Settings struct {
	Roots []string `json:"roots"`
	Games string   `json:"games"`
	Theme string   `json:"theme"`
	// StripAudioSilence makes export trim audio unless told otherwise.
	StripAudioSilence bool `json:"strip_audio_silence,omitempty"`
	// HideDotfiles leaves dotfiles and dot-directories out of the index.
	HideDotfiles bool `json:"hide_dotfiles"`
	AudioTrimDB  int  `json:"audio_trim_db,omitempty"`
}

// CacheRebuild is POST /api/cache/rebuild's answer: what the index holds
// after reading every pack again.
type CacheRebuild struct {
	Packs  int `json:"packs"`
	Assets int `json:"assets"`
}

// ThumbsCleared is POST /api/cache/thumbs/clear's answer: how many
// thumbnail files it removed.
type ThumbsCleared struct {
	Removed int `json:"removed"`
}
