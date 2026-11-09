# burk's recipes. the parent go.work needs gotip; burk builds with the system go.
export GOWORK := "off"

# list the recipes
default:
    @just --list

# run burk from source: just run --version
run *args:
    go run . {{args}}

# go tests, with the race detector
test:
    go test -race ./...

# gofmt and go vet
lint:
    #!/usr/bin/env bash
    set -euo pipefail
    unformatted=$(gofmt -l .)
    if [ -n "$unformatted" ]; then
        echo "not gofmt'd (run gofmt -w .):"
        echo "$unformatted"
        exit 1
    fi
    go vet ./...

# the gate: a milestone is done only when this is green
check: lint test

# install burk into ~/go/bin
install:
    go install .

# fail if a test file the tester's commit <sha> added or changed differs now
untouched sha:
    #!/usr/bin/env bash
    set -euo pipefail
    git diff-tree --root --no-commit-id --name-only -r -z --diff-filter=d {{sha}} \
        | { grep -zE '(_test\.go|\.test\.ts)$|(^|/)(testdata|e2e)/' || true; } \
        | xargs -0 -r git diff --exit-code --stat {{sha}} -- \
        || { echo "the tester's files above changed since {{sha}}: restore them, report the test instead"; exit 1; }
    echo "untouched since {{sha}}"
