# burk

explore every asset pack you own, zipped or loose, and export assets into a game.
one go binary, local only.

## install

    just install        # go install . into ~/go/bin

burk builds with the system go (1.26) and `GOWORK=off`; the justfile exports it.

## commands

| command | does |
| --- | --- |
| `burk` | prints help |
| `burk --version`, `-v` | prints `burk <version>`: the version go stamped from git, or `dev` under `go run` |
| `burk --help`, `-h` | prints help |
| `burk packs` | refreshes the index, then lists every pack it holds, one per line: key, name, kind (`zip`, `folder`, `loose`), size in bytes, sorted by key across the roots. a zip nested in a zip is a `zip` pack keyed `<zip>!/<path>.zip`. when the refresh read or removed anything it says so on stderr, as `burk index` would |
| `burk packs --json` | the same packs as one json document: `{"packs": [{"key", "name", "kind", "size"}]}` |
| `burk packs --root <path>` | scans that folder instead of the configured roots; needs no config |
| `burk index` | refreshes the index and prints `indexed <n> packs, <n> assets in <time>` (what the index holds), then one line per pack: `new  <key>`, `changed  <key>`, `removed  <key>`. a first index prints only the counts. on stderr, `kept <n> files without metadata: the probe could not read them` when the run read files it could not probe. zips nested in zips are packs of their own; `.rar`, `.7z`, `.unitypackage` are listed as `archive`, never opened |
| `burk index --full` | empties the index first and reads every pack again |
| `burk index --root <path>` | indexes that folder instead of the configured roots. the index mirrors the roots of the run, so the configured roots' packs are removed until the next run without `--root` |

## config

`~/.config/burk/config.json` (or under `$XDG_CONFIG_HOME`), hand-written:

    {"roots": ["~/piwa/kamja/assets"], "games": "~/piwa/kamja/games"}

`~` is expanded and relative paths resolve against the working folder. two roots
with the same folder name are refused. under a root, every zip at any depth is a
pack, every top-level folder is a pack of its other files, and the loose files at
the top form a pack named after the root.

## the index

`~/.cache/burk/index.db` (or under `$XDG_CACHE_HOME`): sqlite with fts5, a cache.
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

## just recipes

| recipe | does |
| --- | --- |
| `just run <args>` | runs burk from source |
| `just test` | `go test -race ./...` |
| `just lint` | `gofmt -l` (fails on any file listed) and `go vet` |
| `just check` | lint, then test: the gate |
| `just install` | `go install .` |
| `just real [root]` | `burk index` on the real collection (`~/piwa/kamja/assets`) into a temp cache, read only, then again on the unchanged collection; fails over 3 s, under 95 packs or under 118,037 assets, or when the second run prints more than its counts or takes over 50 ms |
| `just untouched <sha>` | fails if a `_test.go`, `*.test.ts`, `testdata/` or `e2e/` file that commit `<sha>` added or changed differs now, committed or not |
