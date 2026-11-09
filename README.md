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
| `burk packs` | lists every pack under the roots, one per line: key, name, kind (`zip`, `folder`, `loose`), size in bytes, sorted by key |
| `burk packs --json` | the same packs as one json document: `{"packs": [{"key", "name", "kind", "size"}]}` |
| `burk packs --root <path>` | scans that folder instead of the configured roots; needs no config |

## config

`~/.config/burk/config.json` (or under `$XDG_CONFIG_HOME`), hand-written:

    {"roots": ["~/piwa/kamja/assets"], "games": "~/piwa/kamja/games"}

`~` is expanded and relative paths resolve against the working folder. two roots
with the same folder name are refused. under a root, every zip at any depth is a
pack, every top-level folder is a pack of its other files, and the loose files at
the top form a pack named after the root.

## just recipes

| recipe | does |
| --- | --- |
| `just run <args>` | runs burk from source |
| `just test` | `go test -race ./...` |
| `just lint` | `gofmt -l` (fails on any file listed) and `go vet` |
| `just check` | lint, then test: the gate |
| `just install` | `go install .` |
| `just untouched <sha>` | fails if a `_test.go`, `*.test.ts`, `testdata/` or `e2e/` file that commit `<sha>` added or changed differs now, committed or not |
