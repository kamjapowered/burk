# technical design

how burk is built. the stack and the spike numbers are in `product/brief.md`
(technology) and are not repeated here. this file is the shape: the layers, where
each dependency lives, the data, and the two interfaces. nothing is built yet;
files arrive with the milestone that needs them (`roadmap.md`).

## the shape

```
   me (browser)                 agents (terminal)
        │                              │
   view/ui  (ts, embedded)        cmd/  (cobra: flags, wiring)
        │ fetch /api, /raw, /thumb     │
   view/http  (net/http)          view/text  (plain text, --json)
        └──────────────┬───────────────┘
                 domain/service  ── through domain/port
                       │
   adapter/  store (sqlite+fts5) · packfs (zip, nested zip, dir) · probe
             thumb · conf (~/.config/burk) · gamedir (games/<name>/assets)
                       │
   ~/.cache/burk (index, thumbnails)   ~/.config/burk   packs (read only)   games/
```

one binary. `burk serve` is a localhost server; every other command runs and
exits. nothing runs in the background.

## the layers

    view/  ──►  domain/  ◄──  adapter/        cmd/ wires both

the same rule as kamawan and sike (`decisions/0001`), enforced by
`domain/arch_test.go`: `domain/` imports the stdlib and itself, minus `net/http`,
`database/sql`, `archive/zip`, `os` and `os/exec`. it sees packs only as
`io/fs.FS`, so a zip, a nested zip and a folder are the same thing to it.

**every dependency lives in one package.** the allowlist, and nothing else:

| dependency | only in | for |
| --- | --- | --- |
| `github.com/spf13/cobra` | `cmd/` | commands, flags, help |
| `modernc.org/sqlite` (+ `database/sql`) | `adapter/store/` | the index, fts5 |
| `archive/zip` | `adapter/packfs/` | reading packs |
| `image/*` decoders, audio headers | `adapter/probe/`, `adapter/thumb/` | metadata, thumbnails |
| `net/http` | `view/http/` | the browser's api |
| `encoding/json` to disk | `adapter/conf/`, `adapter/gamedir/` | config, licences, manifests |
| `os` env and home dir | `cmd/` | resolving `~/.config`, `~/.cache`, `~` in config. adapters get absolute paths |
| typescript `tsc` 7.0.2 | `view/ui/` (via `bunx`, pinned) | type-checking only |
| three.js (v2) | `view/ui/vendor/` | glb previews |
| pixelify sans, karla (OFL woff2) | `view/ui/static/fonts/` | the ui's two fonts (`decisions/0013`) |
| `playwright-core` 1.56.1 | `e2e/` (bun's cache, pinned in the import) | browser checks (`decisions/0009`) |
| `archive/zip`, `image/*` writers | `testkit/` | synthetic packs for tests and `e2e/gen`; never imported by a non-test package |

a new library or format = a port in `domain/port/`, an implementation in
`adapter/<name>/` (`var _ port.X = (*T)(nil)`), wired in `cmd/wire.go`. no other
go modules: no sqlx, no goose (`decisions/0002`), no image libraries.

## the packages

- `domain/model/` the nouns. `Root`, `Pack`, `Asset`, `Kind`, `Query`, `Page`,
  `Licence`, `Manifest`. the extension → kind table lives here.
- `domain/pack/` pure rules, table-tested: what a pack is under a root (the
  brief's three rules), and which files in a pack look like its licence.
- `domain/port/` the interfaces the services need: `Index` (the store),
  `Opener` (a pack as `fs.FS`), `Prober`, `Thumbs`, `Licences`, `Tags`, `Games`.
- `domain/service/` the use cases, one package: `Index` (scan, refresh),
  `Search`, `Info`, `Licence`, `Tag`, `Preview` (raw bytes, thumbnails), `Export`.
- `adapter/store/` sqlite with fts5: the schema as one embedded `schema.sql`.
- `adapter/packfs/` opens roots, zips and nested zips as `fs.FS`. keeps open zips
  in a pool and decompressed entries in an lru (see serving).
- `adapter/probe/` image size from the header, audio duration (wav, ogg, flac,
  mp3), hand-written from the specs, stdlib only.
- `adapter/thumb/` nearest-neighbour scaling and the disk cache.
- `adapter/conf/` `config.json`, `licences.json` and `tags.json` in `~/.config/burk`.
- `adapter/gamedir/` a game's `assets/` folder: its manifest, copying files in.
- `view/text/` renders models for the terminal: plain text by default, `--json`.
  writes to an `io.Writer`, knows nothing about cobra.
- `view/http/` the server, routes, handlers and the json shapes the browser reads
  (`api.go`).
- `view/ui/` the browser app: `src/*.ts`, `static/` (`index.html`, `style.css`,
  `app.js` built, `css/` (each screen's stylesheet), `fonts/`, `sprites/`),
  `embed.go`, `tsconfig.json`.
- `cmd/` one file per command, plus `wire.go` (builds adapters, hands them to the
  services) and `paths.go` (config, cache and games paths). env is read only here.

## the data

| what | where | lifetime |
| --- | --- | --- |
| config: roots, games folder | `~/.config/burk/config.json` | the owner's, hand-edited |
| confirmed licences | `~/.config/burk/licences.json` | the owner's, written by `burk licence` and the pack page |
| tags | `~/.config/burk/tags.json` | the owner's, written by `burk tag` or by hand (`decisions/0011`) |
| index | `~/.cache/burk/index.db` | a cache: deleting it costs a re-index |
| thumbnails | `~/.cache/burk/thumbs/<crc32>-<size>.png` | a cache |
| exported assets + manifest | `games/<name>/assets/` | the game's, committed with it |

**the index is a cache** (`decisions/0002`): no migrations. the schema's version is
`PRAGMA user_version`; a db with another version is rebuilt: its tables dropped and
made again in one transaction under the write lock, so two first opens cannot
delete the db under each other. anything
that must survive (licence confirmations) lives in `~/.config/burk`, never in the
db.

`config.json`:

```json
{
  "roots": ["~/piwa/kamja/assets"],
  "games": "~/piwa/kamja/games"
}
```

a root's name is its folder's name and must be unique. `--root <path>` replaces
the list for one command.

## packs, assets and ids

- a **pack** is identified by its **key**: the root's name and its path, with `!/`
  stepping into a zip. `assets/kenney-game-assets-all-in-1-3-7-0.zip`,
  `assets/kenney-...zip!/2D assets/Foo.zip`, `assets/kevin-macleod`. its **name**
  is the basename without `.zip`, used for display and `--pack`. a `--pack` that
  matches several names is an error listing their keys.
- an **asset** is a file in a pack: its **locator** is the pack key, `!/`, the path
  inside. its **id** is the first 10 base32 characters of the locator's sha-256
  (`decisions/0003`): stable across re-indexes and cache deletions, short enough for
  an agent, and a collision fails the index loudly (unique constraint).
- **kinds**: `image` (png jpg gif svg), `audio` (wav ogg mp3 flac), `font` (ttf otf),
  `model` (glb obj fbx; glb previewed in v2), `archive` (rar 7z unitypackage:
  listed, not indexed), `other` (listed). only the first three are previewed in v1.
- every row keeps `size`, `crc32` (from the zip's table; loose files get theirs on
  first read, recomputed when their mtime changes), and `width`/`height` or
  `duration` when known.

## indexing

1. **refresh first.** every command starts with a stat pass over the roots (zips
   and loose files: size + mtime) and re-indexes only what changed
   (`decisions/0004`). on a warm cache this is milliseconds; a first run is about a
   second (the spikes). `burk index` does the same pass and prints what changed;
   `--full` drops the db first. a file's **stamp** is its size and mtime: kept per
   zip on disk and per file of a folder or the loose pack. the index mirrors the
   roots of the run: a pack not under them is removed.
2. **list.** each changed pack's entries are read from the zip's table of contents
   (no extraction). a nested zip is read whole into memory and opened from there.
   rows are replaced per pack, in one transaction.
3. **probe.** image sizes and audio lengths are read in the same pass, from
   headers or framing, a zip's entries in parallel: a full index takes 2.05 s with
   them (2026-11-09, `just real`), so there is no second pass.

sqlite runs in wal with a busy timeout, so `burk search` works while `burk serve`
is refreshing.

## search

one fts5 table over the asset's name, its path's folders, its pack's name and its
tags, with the default `unicode61` tokenizer (`_` and `-` split words). a query is
fts terms plus filters (`kind`, `pack`, `tag`: a whole word of the tags column),
sorted by fts rank, then path. an asset's tags are its locator's, its pack's and
those of the zips its pack is nested in. each pack row holds the **tags
fingerprint**, a hash of the `tags.json` entries that apply to it; every refresh
compares it to `tags.json` and rewrites the fts rows of only the packs whose
fingerprint differs, so a hand edit takes effect on the next command. a `pack` filter
holds the pack and every zip nested in it, at any depth: a key equal to it or in
the byte range `[<key>!/, <key>!0)`, never `LIKE`, so `_` and `%` in a key match
only themselves. a zip inside a folder is its own pack, not nested. a tag alone
is a query. **no word and no tag is every asset** (`decisions/0019`), of the kind
and pack asked: the start screen and the pack page's grid. it never reads the fts
index: it is sorted by pack key, then path (a nested zip after its pack), and a page
walks `assets_by_pack (pack, path)`, or `assets_by_kind (kind, pack, path)` for a
kind, up to its limit; its counts are sums of `pack_kinds`, each pack's assets by
kind, written with its assets. a search with words keeps the match leading (`+` on
kind and pack, so sqlite never walks those indexes instead). pages are keyset on
the search's order, `(rank, path, id)` or `(pack, path)`, so the grid can ask for the
next page without offsets: a page's `next` is an opaque cursor of its last hit's
rank, pack, path and id and the index's generation, bumped by every write; a cursor
of an older one is stale (409), and the grid starts over from the first page.
every page also counts the whole search by kind with its `kind` ignored (the kind
tabs), in one grouped count over the same match; the total comes from it, so a
search is still two queries. a pack's own asset count is stored on its row at
write time, so `burk packs` and `/api/packs` (the bar's coins and jars) read no
assets.

## the agents' interface

    burk search [terms] [--type K] [--pack P] [--tag W] [--limit N] [--after C] [--json]
    burk info <id|pack> [--json]
    burk packs [--unlicensed] [--json]
    burk licence <pack> [--file <path>] [--label <text>]
    burk tag <id|pack> <word>... [--remove]
    burk export <game> [<id>...] [--to <dir>] [--dry-run] [--json]
    burk index [--full] [--root <path>]
    burk serve [--addr 127.0.0.1:8095]

plain text is the default: one line per hit, columns separated by two spaces,
nothing decorative, so a hundred hits stay a few hundred tokens. `--json` prints the
same data as one json document. errors go to stderr with a non-zero exit, and say
what to run next (`no index yet: run burk index`, `pack "psx" matches 8: …`).
`burk packs` is not in the brief: an agent needs pack names to filter by.

## serving

- `serve` binds `127.0.0.1` only (`decisions/0007`). handlers check the `Host`
  header is localhost (dns rebinding), and writes accept only
  `application/json` (a cross-site form cannot send it).
- routes: `GET /` and any non-api path → `index.html` (the app routes with
  `history`); `GET /app.js`, `/style.css`, `/fonts/{name}` (woff2 only, `font/woff2`), `/sprites/{name}` (svg only, `image/svg+xml`, its own `default-src 'none'`), `/css/{name}` (css only); `GET /api/search`, `/api/assets/{id}`,
  `/api/packs`, `/api/packs/{key}`, `/api/games`; `PUT /api/tags`, `PUT /api/packs/{key}/licence`,
  `PUT /api/packs/{key}/tags`; `POST /api/export`; `GET /raw/{id}`; `GET /thumb/{id}`.
- a pack's key travels as one escaped path segment (`encodeURIComponent`, `%2F`
  for its `/`), in `/api/packs/{key}` and the page's `/p/<key>`; the mux unescapes
  it. an unescaped key matches no route. the api takes a key, never a name.
- `GET /api/games` answers `{folder, games}`, the games folder's folders by
  name. `POST /api/export` takes `{game, items: [{id, to?}], dry_run?}`, a game
  by name only (a path is `burk export`'s), each `to` an asset's own `--to`,
  checked by `model.CheckFile`; it calls `Index.Export`, so the flock, the
  manifest and every guard are the cli's, and answers `burk export --json`'s
  document. the status comes from the error's kind (`errors.Is`): no games
  folder, game or id 404, a conflict 409, a refusal 400; a dry run with a
  conflict is a 200 holding the plan. the api never restores a manifest.
- `/api/search` clamps `limit` to 2,000, the grid's largest fetch; the cli has no cap.
- serve opens packs through `packfs.Pool`: each zip on disk stays open (its table
  of contents read, its names mapped), keyed by path, opened again when its size
  or mtime changes and dropped when it is gone, all closed when serve stops. a
  nested zip is not kept: it is read into memory on demand. the cli opens per
  command.
- `/raw/{id}`: the entry is decompressed whole (deflated entries cannot be read from
  the middle) into an lru of entries capped at 256 MB, and served with
  `http.ServeContent`, which gives range requests so audio seeks. svg is served as
  `image/svg+xml` and only ever shown through `<img>`, where its scripts do not run.
- `/thumb/{id}`: an image whose sides are both ≤ 256 px is served as `/raw` serves
  it. a larger one is scaled nearest-neighbour to fit 256 px, written to the thumb
  cache (temp file, rename), served from there afterwards. a header whose
  decode would hold over 256 MB (pixels × bytes a pixel of its colour model) is
  refused before decoding; two decodes run at once, a waiting request leaving the
  queue when cancelled; a kept file without the png signature is made again.
  whatever has no thumbnail is a 404.
- `view/http/api.go` holds every json shape the browser reads. `view/ui/src/api.ts`
  mirrors them by hand, and `view/http/contract_test.go` fails when a json field in
  `api.go` is missing from `api.ts`.

## the browser app

typescript, no framework, no packages (`product/brief.md`). `bun build` bundles
`view/ui/src/main.ts` into `view/ui/static/app.js`, which is committed and embedded
so `go build` and `go install` need no bun (`decisions/0005`). bun does not
type-check: `bunx -p typescript@7.0.2 tsc --noEmit -p view/ui` does, from bun's
global cache, so no `node_modules` appears. `bun test` runs the pure modules'
tests (`*.test.ts`).

- `main.ts` boot and routing (`/`, `/a/<id>`, `/p/<key>`, `/export`);
  `title.ts` the page title each route sets (`decisions/0024`).
- `api.ts` typed fetches and the json shapes.
- `bar.ts` the search's parts: the search in the url (`/?q=&kind=&pack=&tag=`),
  its words ("n found", or "n assets" with no words and no tag), the kind tabs,
  the tag mark, the pack filter.
- `header.ts` the bar on every screen: logo, find, pack, the three counters.
- `find_typing.ts` find searched as it is typed into: a pause (`PAUSE`), one
  history entry per burst, enter at once, what each screen searches
  (`typedQuery`, `decisions/0023`).
- `search.ts` the search screen's main column: tabs, panel, nothing found.
- `side.ts` its side column: the selected asset (`chosen.ts`), or the
  picked panel (`picked.ts`, the pack page's too), the bag, the keys.
  `screen_keys.ts` the keys pressed on the document, per screen.
- `components.ts` the parts several screens share: keycap, key row (a button
  pressing its key, `pressKey`), icon, sprite, a framed panel. icons and sprites are `static/sprites/*.svg`, css
  images (`decisions/0015`).
- `grid.ts` the virtualized grid: fixed tiles, rows positioned by arithmetic, only
  visible rows in the dom, pages fetched as the scroll nears their end. the
  arithmetic is pure and tested, in `grid_layout.ts`; a slot is `tile.ts`,
  a link to `/a/<id>`, its clicks `grid_mouse.ts` (`decisions/0020`); the
  selection and the range picked from its anchor `grid_pick.ts`
  (`decisions/0025`).
- `grid_spot.ts` the **spot**: where a tab's grid was left, its scroll and
  its selected asset, kept while the query is the same (the tabs differ in
  kind alone); a tab switch carries the selection when the new tab holds it,
  fetching the grid's pages up to it (`grid.seek`, `decisions/0021`).
- `asset_step.ts` ← and → on an asset page opened from a grid: the grid
  page in the history entry's state, the step selecting in the grid, the
  url replaced (`decisions/0022`). `grid_reach.ts` the grid's walks past its
  loaded pages: `seek` to an id, `hitAt` to an index. `grid_player.ts` the
  grid's `<audio>` for space. `bag.ts` the bag as shown: on each change the
  counter, the side's bag, the marks and what `x` does (`bagVerb`).
- `detail.ts` one asset's page: the heading, the error line, the side (its
  pack and facts, put in bag, open pack, tags, keys); `viewer.ts` the viewer
  per kind: an image, figma's player over an `<audio>`, a font through
  `FontFace`, or none (`decisions/0016`); `scale.ts` an image's whole-number
  scale, a slot's and the viewer's; `asset_copy.ts` copy id and copy export,
  the `burk export` line on the clipboard (`decisions/0024`).
- `pack.ts` a pack's page: the tabs of its search (`?kind=`), the heading,
  its grid (the search of the pack alone), about (facts, its tags, the packs
  nested in it: `/api/packs` by the prefix `<key>!/`), keys; `pack_licence.ts`
  its licence: the confirmed one, or one form to confirm (`decisions/0017`).
- `tray.ts` the selection, each one's folder and the game (`sessionStorage`:
  `burk.selection`, `burk.folders`, `burk.game`); `tray_page.ts` the export
  screen at `/export` (a dry run on every change, the export only when the
  plan has no conflict), `tray_row.ts` its rows, `tray_plan.ts` its words and
  the request (`decisions/0018`).
- `dom.ts` the few helpers the rest share: `h(tag, attrs, ...children)`.

the screens and their rules are `design/ui.md`.

## export

- `burk export <game> <id>...` copies each asset to
  `<game>/assets/<dir>/<basename>`. `<game>` is a plain name, looked up in the
  config's `games` folder, or a path (it holds a `/` or is `.`; `~` expanded, else relative to the working folder), the game folder itself; `--json` names it absolute. `<dir>` is `--to` or the kind's default
  (`images`, `audio`, `fonts`, `models`). the game folder must exist; burk never
  creates a game.
- the manifest is `assets/burk.json`, the source of truth, and `assets/burk.md`, the
  per-file table generated from it (`decisions/0006`). each entry: the file, the
  pack key, the path inside the zip, crc32, size, the pack's licence (file and
  label). burk never touches a hand-written `LICENSE.md`.
- an asset already in the manifest whose file matches its crc32 + size is reported
  `already there`, not copied. a different file at the target path is refused with
  the asset that owns it; `--to` resolves it.
- `burk export <game>` with no ids re-exports from the manifest: whatever is missing
  or changed is copied again from its pack.
- the tray gives each asset its own folder (`ExportRequest.Folders`, by id),
  which takes the place of `--to` for it (`PlanFolders`).
- `--dry-run` prints the plan. the plan is a pure function in `domain/service`
  (selection × manifest × what is on disk) and is where the tests go.

## licences

`domain/pack` ranks a pack's files as licence candidates: names like `licen[cs]e`,
`copying`, `terms`, `credits`, `readme` in the base name, at the shallowest depth
first; `.txt`, none (`LICENSE`), `.md`, `.pdf`, `.html`, `.htm`. ranked from the
index's paths, no zip opened. `burk info <pack>` and the pack page show the candidates and
the confirmed one. confirming writes `licences.json`, keyed by pack key: the chosen
file (or none) and an optional label (`CC0`, `itch.io personal + commercial`). a
pdf licence is linked through `/raw`, the browser shows it.

## tests

- domain: table tests over in-memory `fstest.MapFS` trees. the pack rules, kinds,
  ids, licence ranking and the export plan carry the weight.
- adapters: `packfs` and `probe` against zips and files **built by the test**.
  `testkit/` builds them: zips (stored, deflated, nested), pngs, gifs, wav, ogg,
  flac, mp3 frames, a tiny ttf. no file from a real pack is ever a fixture
  (`CLAUDE.md`, licences).
- store: against a temp db. handlers: `httptest`, status and the content that
  matters. `view/text`: golden files in `testdata/`.
- ts: `bun test` for the pure modules (grid arithmetic, routing, the tray).
- browser (`decisions/0009`): `e2e/gen` writes a synthetic root with `testkit`,
  `burk serve --root` runs on it, `bun test e2e/` drives the headless chromium.
  screenshots go to a temp folder for the reviewer, never compared.
- `just real`: a read-only run against `~/piwa/kamja/assets` with budgets (full
  index ≤ 3 s, refresh ≤ 50 ms, search ≤ 5 ms, the kenney first screen ≤ 1 s). not
  in the gate (it needs the collection), run by every builder whose milestone
  touches indexing, search or serving.

who writes which test, and when, is `process.md`.
