# data

## where it lives

| what | where | lifetime |
| --- | --- | --- |
| config: roots, games folder, theme, defaults | `~/.config/burk/config.json` | the owner's, edited by hand or in settings |
| confirmed licences | `~/.config/burk/licences.json` | the owner's, written by `burk licence` and the pack page |
| tags | `~/.config/burk/tags.json` | the owner's (`decisions/0011`) |
| shortlists | `~/.config/burk/shortlists.json` | the owner's, written by `burk shortlist` |
| index | `~/.cache/burk/index-<hash>.db` | a cache, one per set of roots |
| index refresh lock | `~/.cache/burk/index-<hash>.db.lock` | a cache, alongside its index |
| thumbnails | `~/.cache/burk/thumbs/<crc32>-<size>.png` | a cache |
| exported assets and manifest | `games/<name>/assets/` | the game's, committed with it |

`XDG_CONFIG_HOME` and `XDG_CACHE_HOME` move the two folders (`decisions/0027`).

the index is a cache (`decisions/0002`): no migrations. the schema version is `PRAGMA user_version`; a db with another version is rebuilt in one transaction under the write lock. nothing the owner decides goes in the db.

`<hash>` is of the run's roots, absolute, cleaned and sorted, so `--root` elsewhere leaves the configured index as it was. an older `index.db` is no longer read.

```json
{
  "roots": ["~/piwa/kamjapowered/assets"],
  "games": "~/piwa/kamjapowered/games",
  "theme": "system",
  "hide_dotfiles": true,
  "audio_trim_db": -40
}
```

a root's name is its folder's name and must be unique.

`hide_dotfiles` (default `true`) excludes paths with dot-prefixed names or `__MACOSX` segments inside a root or zip, including nested zips. the `.` and `..` path segments are navigation markers. paths above a root do not affect it. `--root` uses the same setting.

`.glb`, `.fbx` and `.obj` thumbnails are rendered in the browser and cached in `~/.cache/burk/thumbs/<crc32>-<size>.png` (`decisions/0032`).

## packs, assets and ids

- a pack is identified by its key: the root's name and its path, with `!/` stepping into a zip. its name is the basename without `.zip`, used for display and `--pack`. a `--pack` that matches several names is an error listing their keys.
- an asset is a file in a pack. its locator is the pack key, `!/`, the path inside. its id is a hash of the locator (`decisions/0003`); a collision fails the index loudly. manifests store locators, never ids.
- kinds: `image` (png jpg gif svg), `audio` (wav ogg mp3 flac), `video` (mp4 webm mov), `font` (ttf otf), `model` (glb obj fbx), `archive` (rar 7z unitypackage: listed, not indexed), `other`. every kind but `archive` and `other` is previewed; an `.obj` is drawn in a neutral grey, its `.mtl` not read.
- every row keeps size, crc32 (from the zip's table; loose files get theirs on first read, again when mtime changes), dimensions or duration when known (audio length or longest 3d animation clip), and embedded metadata (`metadata`: canonical lowercase key-value text extracted from file headers/tags, e.g. audio `title`, `artist`, `description`, `category`, `subcategory`, `genre`, `comment`, `keywords`, `notes`, and 3d `clips`, `rig`, `meshes`, `bones`).

## indexing

- every command first stats the roots and re-indexes only what changed, by size and mtime (`decisions/0004`). `burk index` does the same and prints what changed; `--full` reads every pack again and replaces the index in one transaction.
- the index stores the `hide_dotfiles` value it was built with (`Version` 15). a changed value forces a full rebuild on the next command; saving it in `settings` rebuilds the running server's index before the response. the new rows and the filter commit together. refreshes read the current setting under the index lock.
- the index mirrors the roots of the run: a pack not under them is removed.
- a changed pack is listed from the zip's table of contents, with no extraction; a nested zip is read whole into memory. rows are replaced per pack in one transaction.
- a zip that cannot be read, nested or not, is a pack with no assets, its size, mtime and an `error` (`decisions/0029`). the run that reads it warns on stderr; it is read again when its size or mtime changes. any other error (permissions, the disk) still stops the run. writing an unreadable zip removes the packs nested in it in the same transaction.
- image sizes and audio lengths are read in the same pass, from headers. a full index took 2.05 s (2026-11-09, `just real`).
- sqlite runs in wal with a busy timeout, so `burk search` works while `burk serve` refreshes.

## search

- one fts5 table over the file name, folders, pack name, unified tags (derived + owner) and embedded metadata, tokenizer `unicode61`. results sort by fts rank, then path.
- an asset's unified tags are its derived tags (its tab tag — `image`, `audio`, `video`, `model` for static 3D models, `animation` for animated 3D models/clips, `font`, or `other` for `other`/`archive` — plus multi-label content tags inferred from extension, metadata, duration, path and pack name: `animations`, `archive`, `project`, `characters`, `props`, `environment`, `tiles`, `textures`, `ui`, `icons`, `vfx`, `sfx`, `music`, `ambient`, `voice`; `decisions/0034`) and its owner tags from `tags.json` (its own, its pack's and those of the zips its pack is nested in). `tags.json` stores only owner tags; derived tags live only in the cache (`asset_tags` and `pack_tags`). each pack row holds a fingerprint of its `tags.json` entries, so a hand edit takes effect on the next command.
- `--tag` (and `?tag=`) is repeatable with AND semantics and matches both derived and owner tags; `--type K` (and `?kind=K`) is sugar for filtering by tag `K`.
- a pack filter includes every zip nested in it: the key itself or the byte range `[<key>!/, <key>!0)`, never `LIKE`, so `_` and `%` match only themselves.
- no word and no tag is every asset (`decisions/0019`). it never reads the fts index: it walks `assets_by_pack` or `assets_by_kind`, and counts come from `pack_tags`. with words, `+` on pack keeps the match leading.
- pages are keyset on the search's order. a cursor carries the index's generation, bumped by every write; an older one is stale (409) and the grid starts over.
- every page counts the whole search per tab tag (`counts`, ignoring the active kind/tab tag) and per content/owner tag (`tag_counts`). a pack's asset count is stored on its row.

## export

- `<game>` is a name looked up in the config's `games` folder, or a path (it holds a `/` or is `.`). the game folder must exist; burk never creates a game.
- files go to `<game>/assets/<dir>/<basename>`; `<dir>` is `--to` or the kind's default (`images`, `audio`, `videos`, `fonts`, `models`).
- the manifest `assets/burk.json` is the source of truth and `assets/burk.md` is generated from it (`decisions/0006`). burk never touches a hand-written `LICENSE.md`.
- an asset already there with its crc32 and size is not copied. a different file at the target is refused, naming its owner.
- `burk export <game>` with no ids copies again whatever is missing or changed.

## licences

`domain/pack` ranks candidates from the index's paths (`licen[cs]e`, `copying`, `terms`, `credits`, `readme`), shallowest first. confirming writes `licences.json`, keyed by pack key: the chosen file or none, and an optional label.

## shortlists

a shortlist is a named, ordered list of candidate assets for the owner to audition, stored in `shortlists.json` keyed by shortlist name (`[a-z0-9][a-z0-9_-]*`). each shortlist holds an optional `note`, a UTC `created_at` timestamp, a `closed` flag, and ordered `items` of `{ "locator": "<pack>!/<path>", "status": "pending" | "picked" | "rejected" }`. items store locators, never ids; ids are computed from locators on read. `burk shortlist close` marks `closed: true` (keeping the shortlist readable while blocking further decisions).

## pack diff and pack-rename

- `burk diff` compares two packs by path, size and crc32, nested zips' files as `<inner.zip>!/<path>`; a nested zip that holds no file or cannot be read is compared as one file. it writes nothing to the packs.
- an argument is a zip or folder on disk, which needs no config or index, or else a pack's key or name. an indexed folder or loose pack is only the files the index gives it, without its zips.
- `burk pack-rename` moves `<old-key>` and `<old-key>!/...` in `licences.json` and `tags.json`, and `<old-key>!/...` items in `shortlists.json`, to the new key. it is all refused when one of the first two has entries to move and already holds the new key; a file with nothing to move is not checked, so a run that failed halfway can be run again. a shortlist then holding a file twice keeps it once, with its decision.

## browser state

the selection, each asset's export folder and the game live in `sessionStorage` (`burk.selection`, `burk.folders`, `burk.game`).
