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

## just recipes

| recipe | does |
| --- | --- |
| `just run <args>` | runs burk from source |
| `just test` | `go test -race ./...` |
| `just lint` | `gofmt -l` (fails on any file listed) and `go vet` |
| `just check` | lint, then test: the gate |
| `just install` | `go install .` |
| `just untouched <sha>` | fails if a `_test.go`, `*.test.ts`, `testdata/` or `e2e/` file that commit `<sha>` added or changed differs now, committed or not |
