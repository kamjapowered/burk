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

# the real collection, read only, against the spike's numbers: a full index
# within 3 s, at least the packs and entries the spike listed
real root="~/piwa/kamja/assets":
    #!/usr/bin/env bash
    set -euo pipefail
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    go build -o "$tmp/burk" .
    out=$(XDG_CACHE_HOME="$tmp/cache" "$tmp/burk" index --root {{root}})
    echo "$out"
    read -r packs assets secs < <(echo "$out" | sed -E 's/^indexed ([0-9]+) packs, ([0-9]+) assets in (.*)$/\1 \2 \3/')
    ms=$(awk -v d="$secs" 'BEGIN { if (d ~ /ms$/) { sub(/ms$/, "", d); print d } else { sub(/s$/, "", d); print d * 1000 } }')
    fail=0
    if (( packs < 95 )); then echo "packs: $packs, want at least 95 (43 + 52 nested)"; fail=1; fi
    if (( assets < 118037 )); then echo "assets: $assets, want at least 118037"; fail=1; fi
    if awk -v ms="$ms" 'BEGIN { exit !(ms > 3000) }'; then echo "full index: $secs, want at most 3s"; fail=1; fi
    exit $fail
