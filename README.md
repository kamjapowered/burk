# burk

explore every asset pack you own, zipped or loose, and export assets into a game.
one go binary, local only.

## install

    just install        # go install . into ~/go/bin

burk builds with the system go (1.26) and `GOWORK=off`; the justfile exports it.
the binary needs nothing else.

to work on it, install the dev tools `bun.lock` pins, then the two browsers the
checks drive:

    bun install --frozen-lockfile
    bun run playwright-core install chromium-headless-shell firefox

## commands

| command | does |
| --- | --- |
| `burk` | prints help |
| `burk --version`, `-v` | prints `burk <version>`: the version go stamped from git, or `dev` under `go run` |
| `burk --help`, `-h` | prints help |
| `burk packs` | refreshes the index, then lists every pack it holds, one per line: key, name, kind (`zip`, `folder`, `loose`), size in bytes, its own asset count (a zip nested in it counts its own), sorted by key across the roots. a broken zip holds 0 assets and its line ends `unreadable: <why>`. a zip nested in a zip is a `zip` pack keyed `<zip>!/<path>.zip`. when the refresh read or removed anything it says so on stderr, as `burk index` would |
| `burk packs --json` | the same packs as one json document: `{"packs": [{"key", "name", "kind", "size", "assets"}]}`, an unreadable one with `error` too |
| `burk packs --unlicensed` | only the packs whose licence is not confirmed in `licences.json`; with `--json` too |
| `burk packs --root <path>` | scans that folder instead of the configured roots; needs no config |
| `burk search [terms]` | refreshes the index, then finds the assets whose file name, folders, pack name, tags or embedded metadata hold every word of terms, sorted by fts rank, then path, then id. with no terms (or only `""`, `*`, `-`) and no `--tag`, it lists every asset, by pack key, then path, a nested zip after its pack. `_`, `-`, quotes and anything not a letter or digit split words, nothing else is fts syntax; a trailing `*` makes a word a prefix: quote it, as zsh globs a bare `*` (`burk search 'door*'`). one line per hit: id, kind, `64x64` or `0.42s` (`-` when unknown), pack name, path; when hits are left out, a last line `<n> more: --limit <total> lists all`. no hit prints nothing and exits 0 |
| `burk search … --type <kind>` | only `image`, `audio`, `font`, `model`, `archive` or `other` |
| `burk search … --pack <pack>` | only the pack with that key or name, exactly, and every zip nested in it at any depth; a nested zip's own key or name narrows to it and its own nested zips. a zip inside a folder is its own pack, not part of the folder's. a name several packs share is an error listing their keys. alone, with no terms, it lists every asset of them, by pack, then path |
| `burk search … --tag <word>` | only the assets tagged with that word, as a whole word in any case: their own tag, their pack's or that of a zip they are nested in, never a name or folder word. alone, with no terms, it lists every one of them. a word that is not one tag word is an error naming it |
| `burk search … --limit <n>` | at most n hits, 50 by default |
| `burk search … --json` | `{"total", "counts", "hits": [{"id", "kind", "pack", "pack_name", "path", "size", "width", "height", "duration_ms"}], "next"}`, unknowns left out; `next`, the cursor of the page after this one, only when one follows; `counts`, every kind with how many the search matched with `--type` ignored, 0 included |
| `burk search … --after <cursor>` | the page after the one whose `--json` said that `next`, same terms and filters; plain text too (its `<n> more` line still counts from the first hit). a cursor no page gave is a `bad cursor` error; one from before the index changed (a pack written, removed or retagged) is a `stale cursor` error: search again from the first page |
| `burk info <id>` | refreshes, then prints an asset one fact per line: `id`, `kind`, `pack`, `path`, `size`, then `crc32`, `dimensions` or `duration` when known (a sound's length, a 3d file's longest animation clip), a `meta.<key>  <value>` line per fact read from the file: its own tags (`title`, `artist`, `description`, `category`, `subcategory`, `genre`, `comment`, `keywords`, `notes`; from wav, mp3, ogg and flac), and `clips` (animation names, comma-space separated), `rig` (`mixamorig_`, `CC_Base_`, `Bip01_`, `ValveBiped_` or `DEF-`, from the bone names; `mixamorig:` counts as `mixamorig_`), `meshes` and `bones` (from glb and fbx, never obj), sorted by key, and `tags  <word> …` when it has any: its own and those of its pack and the zips that pack is nested in, sorted. `--json`: `{"asset": {…, "tags": [...], "metadata": {…}}}`, `tags` a list even when empty, `metadata` left out when the file holds none |
| `burk info <pack>` | a pack by key or name: `key`, `name`, `kind`, `size`, `assets  <n>: image <n>, audio <n>, …`, `tags  <word> …` when the pack itself has any, then its licence: `licence  <file>` or `licence  none`, and `label  <label>` when it has one; or, unconfirmed, `licence  not confirmed` and one `candidate  <path>` per file that may be it, best first. `--json`: `{"pack": {"key", "name", "kind", "size", "assets", "kinds", "tags", "licence", "candidates"}}`, `licence` `{"file", "label"}` or `{"none": true, "label"}` or null; `candidates` only while it is null |
| `burk licence <pack> --file <path> [--label <label>]` | refreshes, then confirms that file of the pack, any file, as its licence in `licences.json`, replacing what was confirmed before; prints `key`, `licence` and `label` lines. a path the pack does not hold is an error |
| `burk licence <pack> --none [--label <label>]` | confirms the pack has no licence file; the label says what it is (`itch.io personal + commercial`) |
| `burk tag <id\|pack> <word>...` | refreshes, then adds the words to the asset with that id, or to the pack with that key or name, in `tags.json`; a pack's words apply to every asset in it and in the zips nested in it. words are lower-cased, sorted, each once; prints `id` and `locator`, or `key`, then `tags  <word> …`: every word the key holds now. a word that is not letters and digits alone (`sci-fi`, `low_poly`, `cozy town`, `ui*`) is refused naming it, and nothing is written |
| `burk tag … --remove` | removes the words instead; a word the key does not hold is an error naming it, and nothing is removed. a key left with no word leaves `tags.json` |
| `burk shortlist create <name> <id>... [--note <text>]` | refreshes, then saves those assets, in that order, each once and `pending`, as a shortlist in `shortlists.json`; prints `created  <name>`. a name is `[a-z0-9][a-z0-9_-]*`, and one in use, closed ones included, is refused. an unknown id refuses the whole command |
| `burk shortlist list [--all] [--json]` | one line per open shortlist, by name: name, `open` or `closed`, `<n> picked`, `<n> rejected`, `<n> pending`, the note. `--all` lists closed ones too. `--json`: `{"shortlists": [{"name", "note", "created_at", "closed", "picked", "rejected", "pending"}]}`. needs no config or index |
| `burk shortlist show <name> [--json]` | refreshes, then prints `name`, `note`, `created`, `closed  yes` when closed, and one line per item: id, status, kind, `64x64` or `0.42s` (`-` when unknown), locator. an item no longer indexed has `missing` for its kind. `--json`: `{"shortlist": {"name", "note", "created_at", "closed", "items": [{"id", "status", "locator", "asset" or "missing": true}]}}` |
| `burk shortlist decide <name> [--pick <id>,…] [--reject <id>,…] [--reset <id>,…]` | sets those items `picked`, `rejected` or `pending` again; prints `decided  <name>`. refused whole when an id is not an item or has two statuses, or the shortlist is closed. needs no config or index |
| `burk shortlist close <name>` | closes it: still shown, no more decisions; prints `closed  <name>`. needs no config or index |
| `burk search`, `burk info`, `burk licence`, `burk tag`, `burk shortlist create`, `burk shortlist show` `--root <path>` | as for `burk packs` |
| `burk export <game> <id>...` | refreshes, then copies each asset into `<game>/assets/<folder>/<basename>`. `<game>` is a plain name, a folder in the config's `games`, or a path (it holds a `/` or is `.`; `~` expanded, else relative to the working folder) to the game folder itself, which needs no `games` in the config: `images`, `audio`, `fonts` or `models` by kind; `other` and `archive` need `--to`. the game folder must exist; burk never creates one. one line per asset: `new`, `already there` or `conflict`, the file, id, locator; a conflict ends `owned by <locator>` or `not exported by burk`. an asset in the manifest stays at its file and is copied again only when that file is missing or differs from the manifest's size and crc32; an identical file already at the target is `already there` and recorded. any conflict refuses the whole export and writes nothing. each file is streamed to a temp file beside it, checked against the index's size and crc32 (when it has one), then renamed. a file that would leave `assets/` (a zip entry named `..`, a hand-edited `burk.json`, a symlinked folder) or take the place of `burk.json`, `burk.md` or `LICENSE.md` in any case, as a file or a folder, refuses the whole export. exports into one game take turns: a flock on the game folder. the packs are only read |
| `burk export … --to <folder>` | puts every new asset in that folder inside `assets/`; a folder outside it, `assets/` itself, or one starting with `burk.json`, `burk.md` or `LICENSE.md` is refused before the refresh |
| `burk export <game>` | restores the manifest: copies again whatever is missing or changed. no `burk.json` yet prints nothing (`--json`: no steps) and exits 0. an entry whose pack or file is gone from the index is an error naming its locator, after the rest is restored; the entry stays |
| `burk export … --dry-run` | prints the plan, writes nothing; a conflict still exits 1 |
| `burk export … --json` | `{"game", "dry_run", "steps": [{"outcome", "file", "id", "pack", "path", "owner"}]}`, `owner` only for a conflict that has one. `game` is the name, or for a path the absolute game folder |
| `burk serve` | refreshes, then serves the browser app at `127.0.0.1:8095` and prints `http://127.0.0.1:<port>` as its first line; ctrl-c stops it. every page has the bar and a title naming what it shows (the words, `tag <tag>` or `every asset`, the file, the pack, `shortlists`, the shortlist name, `export`, then ` · burk`): the logo, `find` (the words), the `pack` select, and four counters: assets in the index, packs, open shortlists (a link to `/shortlists`), and the bag (assets put in it, a link to `/export`). the search screen: kind tabs (all, then each kind, each with its count for the words), "<n> found" and the tag filter as a removable mark, over a grid of slots (a 128 px face and the name; an image from `/thumb`, pixelated at a whole scale on a checkerboard, a `.glb` or `.fbx` its thumbnail, drawn by the browser the first time the slot is shown and kept (its extension until then, and for good when the model does not load), an audio its length, a font `Aa`, any other file its extension; a slot in the bag carries the bag's mark), only the rows in view in the dom, the next page fetched as the scroll nears the end; the grid is as tall as the whole result; a scroll past the loaded rows fetches pages up to it, larger ones (up to 2,000 hits) when it is far, saying `loading <n> of <total>` meanwhile. find searches as it is typed into, about 150 ms after the last key, keeping the kind, pack and tag (on a pack page, that pack and its tab; elsewhere everything); a burst of typing is one history entry, enter searches at once, and the pack select applies on change with the words in find. the search lives in the url (`/?q=&kind=&pack=&tag=`), so back, reload and a pasted link show it again; a tag shows as a mark beside the count, a click on it clears it. with no words and no tag, the grid holds every asset, by pack then path, headed `<n> assets`; a search that finds nothing says `nothing matches “<words>”`, every tab 0. beside the grid, the side: the selected slot's asset (its name, kind with dimensions or length, pack, licence label or `not confirmed`; open, or for a sound play / stop; put in bag), the bag (at least 10 slots, in the order put in; export to a game) and the keys that work there. keys: `/` focuses find, arrows move the selection, enter opens the asset (`/a/<id>`), space plays the selected audio (again stops it), `x` puts it in the bag (again takes it out; the button and the keys say which), escape or the browser's back returns to the grid scrolled where it was, the tile selected and focused, so the arrows go on from it. each kind tab keeps its scroll and selected slot while the words, pack and tag stay the same (back and forward too), and a tab switch keeps the selected asset selected and in view when the new tab holds it, fetching the pages up to it; new words start at the top. the pack page's tabs do the same. the mouse does what the keys do: a click selects a slot, a double click opens it; a slot is a link to `/a/<id>`, so ctrl, cmd or middle click opens it in a new tab; each keycap in a keys legend is a button that presses its key (`arrows` presses →); a click on a bag slot selects its asset in the grid, or shows it in the side when the grid lacks it, a double click opens it, and the × in its corner takes it out of the bag. shift-click and shift with an arrow pick every slot from the last one selected to it, on the search and a pack's grid: the side then shows `<n> picked` (its kinds and packs) with one button, and `x` or the button puts them all in the bag at its end, or takes them all out when all are in; a plain click or arrow, or escape, picks one again. the asset page (`/a/<id>`): the file's name (and an image's scale, `×36`, or `×0.65` when shrunk), the error line under it (a font that did not load, the server's error, a refused tag), and the viewer: an image scaled by the largest whole number that fits (shrunk when larger), pixelated, on a checkerboard, an svg only ever as an `<img>`; a sound with its own player (play / pause, also on space; a progress bar a click seeks on; `<played> of <length>`); a font through `FontFace`, an editable sample field, then the sample, the capitals, and the small letters with the digits, at 56, 33.6 and 22.4 px; a `.glb` or `.fbx` in a 3d view (drag orbits, the wheel zooms, framed to the model; with animation clips, play / pause also on space, a scrubber, the time and, with more than one, a clip select), drawn by three.js, fetched only then; anything else `no preview` and its extension (`· not indexed` for an archive). beside it the side: the pack's name and the asset's facts (path, kind · extension, size in KB / MB of 1024, dimensions or duration, id), put in bag (`x`), which puts the id in the bag, kept in the tab's `sessionStorage` (`burk.selection`) and counted in the bar, then reads take out and takes it out again, and open pack; copy id and copy export, which put the id or the `burk export <game> <id>` line an agent runs on the clipboard (the game chosen on the export screen, else `<game>`; `--to` the folder given there, else `--to <folder>` for a kind with no folder of its own; a word a shell would split, single-quoted), saying `copied` a moment; its tags as marks, its own removed with their ×, added by typing words (spaces or commas between) and enter, a refused word's error shown and nothing changed; the keys. a file not indexed has no put in bag, no tags, and only escape. opened from a grid (the search's or a pack's), ← and → step to the grid's previous and next asset, fetching the next page past the loaded ones, the url replaced, so one back returns to the grid on the asset stepped to; a page loaded by its url has no steps. `x` also puts in or takes out the selected tile on the search or a pack's grid. the pack page (`/p/<key>`, the key one escaped segment): kind tabs counting its grid, its nested zips included (all their sum; the tab in the url as `?kind=`), over a panel with the pack's name and `<n> assets` for the tab, and its assets and its nested zips' in the grid, opened and left as from the search. beside it: about (kind, size, `inside`: the packs nested in it and the files it does not index), its own tags as marks, each linking the search filtered by it (`/?tag=<word>`), removed with ×, added with enter, and the packs nested in it, linked; the licence, confirmed as its file (linked through `/raw` in a tab of its own, or `no licence file`) and its label, or else one form: `not confirmed`, a radio per candidate best first (the best checked; only three until `show all <n>`), `no licence file` last (checked when there is no candidate), a label field and one confirm; and the keys (arrows, enter, space, `x`, escape back, to `/` when the page was loaded). the export screen (`/export`): `export the bag` and `<n> files`, the `game` select over `/api/games` (none chosen until one is, kept as `burk.game`) and its folder (the game's `assets`, the games folder while none is chosen); a row per asset in the bag, in the order put in: its slot, name and pack, its `folder` field (kept as `burk.folders`, empty is its kind's), the file it goes to inside `assets/` (a conflict's owner beside it) and its plan mark (`new`, `already there`, `conflict`), from a dry run redone on every change, and remove. beside it the plan: the count of each outcome while there is a plan, one line (`choose a game`, the conflict's, the server's refusal, or `exported <n> files into <game>, listed in assets/burk.json.`) and export, disabled while nothing is planned or the plan has a conflict; once an export is done, `empty the bag`, which empties it and keeps the game; with the bag empty, `the bag is empty` and the `x` key. escape goes back, or to `/` when the page was loaded. the shortlists screen (`/shortlists`) lists open shortlists, with a toggle for closed ones, their state, counts and notes. an audition (`/shortlists/<name>`) shows the note, ordered items, statuses and active preview; pick, reject or reset with buttons or `p`, `r`, `u`, step with arrows, play with space, toggle the bag with `x`, and return with escape. send picked to bag adds indexed picks; closing disables decisions. it refreshes again before each api request but `/raw`, `/thumb` and `PUT /api/thumbs`. it answers only a `Host` of `localhost` or `127.0.0.1`, any other with 403, and a request other than GET only as `application/json` (`decisions/0007`) |
| `burk serve --addr 127.0.0.1:<port>` | another port; `:0` picks a free one. any other host, `[::1]` and `0.0.0.0` included, is refused |
| `burk serve --root <path>` | as for `burk packs` |
| `burk index` | refreshes the index and prints `indexed <n> packs, <n> assets in <time>` (what the index holds), then one line per pack: `new  <key>`, `changed  <key>`, `removed  <key>`. a first index prints only the counts. on stderr, `kept <n> files without metadata: the probe could not read them` when the run read files it could not probe. zips nested in zips are packs of their own; `.rar`, `.7z`, `.unitypackage` are listed as `archive`, never opened |
| `burk index --full` | empties the index first and reads every pack again |
| `burk index --root <path>` | indexes that folder instead of the configured roots. the index mirrors the roots of the run, so the configured roots' packs are removed until the next run without `--root` |

errors go to stderr with exit 1, and say what to run next (`burk packs`,
`burk search`, `--help`). `search` and `info` say on stderr what their refresh
changed, as `packs` does. `burk export` has no `--root`: it reads the
configured roots and the configured games folder.

## config

`~/.config/burk/config.json` (or under `$XDG_CONFIG_HOME`), hand-written:

    {"roots": ["~/piwa/kamjapowered/assets"], "games": "~/piwa/kamjapowered/games"}

`~` is expanded and relative paths resolve against the working folder. two roots
with the same folder name are refused. under a root, every zip at any depth is a
pack, every top-level folder is a pack of its other files, and the loose files at
the top form a pack named after the root.

## licences

`~/.config/burk/licences.json` (or under `$XDG_CONFIG_HOME`), written by
`burk licence`, keyed by pack key: `{"<key>": {"file": "License.txt", "label": "CC0"}}`
or `{"<key>": {"none": true}}`. it is not in the cache, so it survives a deleted
index. a candidate is a file whose name, not its folders, holds `licence`,
`license`, `copying`, `terms`, `credits` or `readme`, in any case, ending in
`.txt`, `.md`, `.pdf`, `.html`, `.htm` or nothing (`LICENSE`); shallowest first,
then in that order of words, then of extensions, then by path. ranked from the
index, no zip is opened. `burk licence` holds an exclusive lock on
`licences.json.lock` beside it while it reads and rewrites the file, so runs at
once all land. a hand edit with an unknown field (`"lable"`) is an error naming
the file and the key: fix or delete it.

## tags

`~/.config/burk/tags.json` (or under `$XDG_CONFIG_HOME`), written by `burk tag`,
keyed by pack key or locator: `{"<key|locator>": ["medieval", "ui"]}`
(`decisions/0011`). it is not in the cache, so it survives a deleted index. every
command's refresh copies the tags into the index's search terms, so a hand edit
takes effect on the next command: the index keeps a fingerprint of the entries that
apply to each pack and rewrites the search terms of only the packs whose entries
changed. a tag of a pack or locator no longer there changes nothing. `burk tag`
holds an exclusive lock on `tags.json.lock` beside it while it reads and rewrites
the file. a hand edit that is not a list of words, or with a word `burk tag` would
refuse (`"UI"`, `"sci-fi"`), is an error naming the file and the key: fix or
delete it.

## shortlists

`~/.config/burk/shortlists.json` (or under `$XDG_CONFIG_HOME`), written by
`burk shortlist`, keyed by name:
`{"<name>": {"note", "created_at", "closed", "items": [{"locator", "status"}]}}`.
it stores locators, never ids, and is not in the cache, so it survives a deleted
index. writes hold an exclusive lock on `shortlists.json.lock` beside it and
replace the file whole. a hand edit with an unknown field, name or status is an
error naming the file: fix or delete it.

## a game's manifest

every export writes `assets/burk.json` and regenerates `assets/burk.md`, the
per-file table, from it; burk never writes `LICENSE.md` (`decisions/0006`).
`burk.json` is `{"files": [{"file", "pack", "path", "crc32", "size", "licence"}]}`,
sorted by file: pack key and path, never an id; `crc32` 8 hex digits; `licence`
as in `licences.json` or null when not confirmed, refreshed from it on every run.
an unknown field, or a `file` outside `assets/` or naming one of those three, is an
error naming the entry.

## the index

`~/.cache/burk/index-<hash>.db` (or under `$XDG_CACHE_HOME`), one per set of roots: sqlite with fts5, a cache.
deleting it costs a re-index; a db from another schema version is rebuilt.
every command refreshes it first: a zip whose size or mtime changed is read
again, with the zips nested in it; a folder or the loose pack is read again when
a file in it was added, removed or changed. loose files get their crc32 when
first indexed and again when their size or mtime changes; loose archives get
none. a command waits for another one's refresh instead of failing. each image
read gets its width and height (png, jpg, gif from the header; svg from
`width`/`height` in px, else its `viewBox`, else no size and no error), each sound its length (wav, flac,
ogg vorbis and opus, mp3), as columns `width`, `height`, `duration_ms`. a file
the probe cannot read keeps its row with those null. an asset's id is the first 10 lower-case crockford base32 characters of the sha-256
of its locator (`<pack key>!/<path inside>`).

## serve

the routes: `GET /api/search?q=&kind=&pack=&tag=&limit=&after=` (as `burk search --json`, plus
`crc32`; an empty `q` with no tag is every asset, as `burk search` with no terms; limit 50 by default, a larger one than 2,000 clamped to 2,000; `after=` takes a page's `next`; a bad query, an unknown pack or a bad cursor is a 400, a stale cursor a 409, on which the grid starts over from the first page),
`GET /api/packs` (`[{"key", "name", "assets"}]`, every pack by key, nested zips included),
`GET /api/assets/{id}` (as `burk info --json` of an asset, without `metadata`),
`GET /api/packs/{key}` (the key one escaped path segment, `%2F` for its `/`: `burk info <key> --json`'s pack, plus `ids`, the asset id of the licence file and of each candidate, for `/raw`; an unknown key, a name or an asset's id a 404),
`PUT /api/packs/{key}/licence` (`{"file"}` or `{"none": true}`, with `"label"` or not: `burk licence <key>`, in the same `licences.json`; a file the pack does not hold is a 400 naming it; answers the pack),
`PUT /api/packs/{key}/tags` (`{"words", "remove"}`: `burk tag <key> <word>...`, in the same `tags.json`; answers the pack),
`PUT /api/tags` (`{"id", "words", "remove"}`: `burk tag <id> <word>...`, `--remove` when `remove`, on an asset's id only, in the same `tags.json`;
answers the asset as `/api/assets/{id}`: `tags` its own and its packs', `pack_tags` (`[{"tag", "pack"}]`) those a pack around it holds, which the page shows without a ×; a bad or missing word, or a word to remove it lacks, is a 400 naming it; an unknown id or a pack's key a 404), `GET /api/games` (`{"folder", "games"}`: the config's games folder and its folders by name, no dot folder; no `games` in `config.json` is a 404 saying to add one, and serve still runs), `POST /api/export` (`{"game", "items": [{"id", "to"}], "dry_run"}`: `burk export <game> <id>...` through the same service, flock and manifest, each item's `to` its own `--to`; answers `burk export --json`'s document; `game` a name only, a path a 400 pointing to `burk export <path>`; no items, an unknown field or a refused folder a 400, an unknown game or id a 404, a conflict a 409 that writes nothing, a dry run with a conflict a 200 with the plan), `PUT /api/thumbs/{id}` (`{"png": "<base64>"}`: keeps a whole png of at most 2 MiB as the thumbnail of a `.glb` or `.fbx`, answering 204; another asset or what is no whole png is a 400, a larger one a 413, an unknown id a 404), `GET /raw/{id}` (the
file's bytes with range requests, so audio seeks: a file within the 256 MB lru is
read whole once and kept, requests for it at once sharing one read; a larger loose
file or stored zip entry is read in place, only the bytes asked for; a larger
deflated entry is streamed whole with `Accept-Ranges: none`; html and unknown types as `application/octet-stream`,
every one under a `sandbox` content security policy), `GET /thumb/{id}` (what a
tile shows: an image with both sides within 256 px, or any svg, as `/raw` serves
it; a larger png, jpg or gif scaled nearest-neighbour so its longer side is 256,
as a png kept in `~/.cache/burk/thumbs/<crc32>-<size>.png` (or under
`$XDG_CACHE_HOME`) and served from there afterwards; an image whose header says
its decode would hold over 256 MB (pixels × bytes a pixel: 4 for 8-bit rgba, 8 for
16-bit), one that does not decode, or anything not an image is a 404,
and the tile shows its extension; a `.glb` or `.fbx` is the png last put for it, in the same cache, else a 404; two thumbnails are made at once, the rest wait,
a cancelled request leaving the queue; a kept file that is no png is made again), `/app.js`, `/static/viewer3d.js` (three.js and the 3d viewer, embedded), `/style.css`, `/fonts/<name>.woff2` (the ui's two fonts, embedded), `/sprites/<name>.svg` (the ui's pixel sprites and icons, embedded, `image/svg+xml`), `/css/<name>.css` (each screen's stylesheet, embedded), and
`index.html` for any other path, under a policy of `'self'` only: no inline script or style, no frame, no object. every error is `{"error": "…"}` as json.
serve keeps each zip on disk open across requests, opening it again when its size
or mtime changes and dropping it when it is gone; zips nested in zips are read
on demand.

## just recipes

| recipe | does |
| --- | --- |
| `just run <args>` | runs burk from source |
| `just test` | `go test -race ./...` |
| `just lint` | `gofmt -l` (fails on any file listed) and `go vet` |
| `just ts` | `tsc --noEmit` on `view/ui` (strict, its tests too), with the typescript `bun.lock` pins (`node_modules/.bin/tsc`) |
| `just js` | `bun build` bundles `view/ui/src/main.ts` into `view/ui/static/app.js` and `view/ui/src/viewer3d.ts`, minified, into `view/ui/static/viewer3d.js`; run it after touching `view/ui/src`, and commit the bundles |
| `just js-check` | fails when a committed bundle differs from a fresh one, and says to run `just js` |
| `just js-test` | `bun test` over `view/ui` |
| `just e2e` | the browser checks (`decisions/0009`): `bun test ./e2e`, 8 files at once, builds burk, writes synthetic packs, runs `burk serve` on them in a temp home and drives the chromium headless shell and, for the core flows, firefox through the locked `playwright-core`, one browser per file. `BURK_CHROME` and `BURK_FIREFOX` are the browsers, each the binary or its `chromium_headless_shell-<n>` or `firefox-<n>` folder, by default the newest one in `~/Library/Caches/ms-playwright` on macOS, `$XDG_CACHE_HOME/ms-playwright` (`~/.cache/ms-playwright`) on linux; without one it says to run `bun run playwright-core install chromium-headless-shell` or `... install firefox`. screenshots land in a temp folder it names |
| `just docs-check` | the docs: layout, line limits of `AGENTS.md` and `docs/status.md`, dead links, stale paths |
| `just check` | docs-check, lint, ts, js-check, js-test, test, then e2e: the gate |
| `just install` | `go install .` |
| `just real [root]` | `burk index` on the real collection (`~/piwa/kamjapowered/assets`) into a temp cache, read only, then again on the unchanged collection; fails over 8 s, under 171 packs or under 126,181 assets, or when the second run prints more than its counts or takes over 50 ms; then `footstep*`, `door*` and `tree` through the search service, failing under 167, 1,281 or 1,855 hits or over 5 ms (best of five, the search alone); then the first 100 `texture` images of the kenney 3.7.0 pack through `/thumb`, 6 at a time, on a cold thumb cache in the temp folder, failing over 1 s |
| `just untouched <sha>` | fails if a `_test.go`, `*.test.ts`, `testdata/` or `e2e/` file that commit `<sha>` added or changed differs now, committed or not |
