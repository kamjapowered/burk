# 0034 — unified tags (2026-12-26, agreed)

## context

`issues/0009`: file kinds (`image`, `audio`, `font`, `model`, `archive`, `other`) are too coarse for finding game assets, while `tags.json` (`decisions/0011`) starts empty across ~130k assets. introducing a separate `category` facet alongside `kind` and `tag` would create three overlapping classification axes.

the owner's direction: **unify classification into one concept — `tags`**. everything we derive (file type, content categories like `sfx`, `music`, `ui`, `icons`, `tiles`, `textures`, `characters`, `animations`, `props`, `environment`, `vfx`, `ambient`, `voice`) and everything the owner writes in `tags.json` are all just tags. UI tabs (`image`, `audio`, `font`, `model`, `archive`, `other`) are simply UI sugar over tags: an asset with the tag `audio` appears in the `audio` tab.

## decision

make **tags** the single unified taxonomy for browsing, filtering, and tabs across the CLI and `burk serve`.

### 1. unified tag sources (cache + `tags.json`)

every indexed asset has a unified set of lowercase tags in the index cache, formed from the union of:
- **derived tab tag:** `image`, `audio`, `video`, `model` (static 3D models), `animation` (animated 3D models/clips with clips or `duration_ms > 0`), `font`, or `other` (for `other` and `archive` kinds; `archive` stays a derived content tag).
- **derived content tags (multi-label):** computed deterministically at index time by a pure function in `domain/model` from `kind`, extension, pack name, asset path segments, `duration_ms`, and probed embedded metadata (`clips`, `meshes`, `rig`/`bones`, audio `genre`/`category`/`subcategory`). an asset may receive zero, one, or multiple content tags (e.g. a rigged animated `.glb` receives `animation`, `characters`; a `.blend` receives `other`, `project`; a `.unitypackage` receives `other`, `archive`, `project`; a `.wav` horror footstep receives `audio`, `sfx`). vocabulary:
  `animations`, `archive`, `project`, `characters`, `props`, `environment`, `tiles`, `textures`, `ui`, `icons`, `vfx`, `sfx`, `music`, `ambient`, `voice`.
- **owner tags (`~/.config/burk/tags.json`):** the owner's manual tags on the asset, its pack, or ancestor zips (`decisions/0011`). `tags.json` continues to store *only* what the owner explicitly wrote (`decisions/0002`); derived tags live only in the sqlite cache.

### 2. technical `kind` vs user-facing `tags`

- `asset.kind` remains an internal technical property of the file's format/extension used to decide how to probe, preview (image vs waveform vs font specimen vs 3D viewport), and choose the default export folder (`images/`, `audio/`, `fonts/`, `models/`).
- filtering, browsing, and tabs operate on **tags**. manually tagging a `.png` with `audio` makes it appear in the `audio` tab and match `--tag audio`, while still previewing safely as an image.

### 3. storage (cache only, `decisions/0002`)

- add `asset_tags (seq INTEGER NOT NULL REFERENCES assets(seq), tag TEXT NOT NULL, PRIMARY KEY (seq, tag))` with index `asset_tags_by_tag (tag, seq)` and `pack_tags (pack TEXT NOT NULL REFERENCES packs(key), tag TEXT NOT NULL, assets INTEGER NOT NULL, PRIMARY KEY (pack, tag))` for fast tag filtering and tab/tag counts without scanning `assets`.
- all unified tags (derived + owner) are also written to `assets_fts.tags` so free-text search matches them identically.
- bump `store.Version` so existing indexes rebuild automatically.

### 4. cli & api (`m23.1`)

- `burk search [terms] [--tag W]... [--type K] [--pack P] [--limit N] [--after C] [--json]`:
  - `--tag` is repeatable (`--tag audio --tag sfx`, AND semantics); `GET /api/search` accepts repeatable `tag=` params.
  - `--type K` (and `?kind=K`) stays supported as sugar/alias for filtering by tag `K` (validating against known kind names so existing scripts keep working).
  - `Counts` (`counts` in `--json` and `/api/search`) counts the 7 tab tags (`image`, `audio`, `video`, `model`, `animation`, `font`, `other`) from unified tags (ignoring the active tab tag filter so sibling tabs keep their counts). `TagCounts` (`tag_counts` in `--json` and `/api/search`) reports counts for non-tab tags (derived content tags + owner tags) matching the current query.
- `burk info <id>` and `GET /api/assets/{id}` keep `tags` as owner tags (own + pack) and `pack_tags` as pack-inherited owner tags, and add `derived_tags` for the asset's derived tags (printed as `derived_tags` in `burk info` plain text when non-empty).

### 5. tabs & browsing in `burk serve` (`m23.2`)

- the `assets` view tabs (`all`, `image`, `audio`, `video`, `model`, `animation`, `font`, `other`) are UI sugar over `?tag=<tab>` — backed by the unified tag counts, not `assets.kind`.
- `assets` shows browsable content-tag filters (scoped to tags present in the current view/tab) that add removable `[tag ×]` tokens to the search bar and compose with any active tab or owner tag.
- in the sidebar, owner tags remain removable (`×`); derived tags are shown read-only (not written to `tags.json`).

## consequences

- one concept (`tags`) for users, agents, CLI, and UI tabs — no separate `category` flag, column, or filter UI competing with tags.
- multi-label classification works naturally (`characters` + `animations`, `ui` + `icons`, `sfx` + owner tag `horror`).
- zero manual setup on day one (~90% of real `image`, `model`, and `audio` assets receive content tags automatically) and zero new config files in `~/.config/burk/`.
- refining derived tag rules later is a pure code change + `store.Version` bump.

**revisit if** the owner later wants to suppress a specific derived tag on a pack or asset (e.g. `-ui` in `tags.json`), or customize which tags appear as top-level tabs in `settings`.
