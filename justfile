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

# type-check view/ui with tsc, pinned, from bun's cache (decisions/0005)
ts:
    bunx -p typescript@7.0.2 tsc --noEmit -p view/ui

# bundle view/ui/src/main.ts into the committed view/ui/static/app.js
js:
    bun build view/ui/src/main.ts --outfile view/ui/static/app.js

# fail if the committed app.js is not what view/ui/src bundles to now
js-check:
    #!/usr/bin/env bash
    set -euo pipefail
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    bun build view/ui/src/main.ts --outfile "$tmp/app.js" > /dev/null
    cmp -s "$tmp/app.js" view/ui/static/app.js \
        || { echo "view/ui/static/app.js is stale: run just js and commit it"; exit 1; }

# bun test over view/ui
js-test:
    bun test ./view/ui

# the browser checks (decisions/0009): burk serve on synthetic packs, driven
# through playwright-core in the chromium headless shell at BURK_CHROME (the
# binary or its chromium_headless_shell-<n> folder), by default the newest
# one playwright installed
e2e:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ "$(uname)" = Darwin ]; then
        cache="$HOME/Library/Caches/ms-playwright"
    else
        cache="${XDG_CACHE_HOME:-$HOME/.cache}/ms-playwright"
    fi
    # shell_in prints the executable headless shell inside an install folder
    shell_in() {
        for layout in linux64 mac-arm64 mac-x64; do
            found="$1/chrome-headless-shell-$layout/chrome-headless-shell"
            if [ -f "$found" ] && [ -x "$found" ]; then echo "$found"; return; fi
        done
    }
    bin="${BURK_CHROME:-}"
    if [ -z "$bin" ]; then
        # newest first: an install with no shell in it does not hide an older one
        while IFS= read -r install; do
            bin=$(shell_in "$install")
            if [ -n "$bin" ]; then BURK_CHROME="$bin"; break; fi
        done < <(ls -d "$cache"/chromium_headless_shell-* 2>/dev/null | sort -Vr || true)
    elif [ -d "$bin" ]; then
        bin=$(shell_in "$bin")
    fi
    if [ ! -f "$bin" ] || [ ! -x "$bin" ]; then
        echo "no chromium headless shell at BURK_CHROME=\"${BURK_CHROME:-}\" nor in $cache"
        echo "install it with: bunx playwright-core@1.56.1 install chromium-headless-shell"
        exit 1
    fi
    BURK_CHROME="$BURK_CHROME" bun test ./e2e

# the docs: layout, line limits, links and paths (docs_check_test.go). the
# variable skips the tests that run this recipe
docs-check:
    BURK_DOCS_CHECK_NESTED=1 go test -count=1 -run '^TestDocs' .

# the gate: a milestone is done only when this is green
check: docs-check lint ts js-check js-test test e2e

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

# the real collection, read only, its index in a temp cache: a full index
# within 8 s, at least the packs and entries the collection holds, a refresh of
# the unchanged collection within 50 ms that prints only its counts, then the
# spike's searches and every asset (no terms), each with at least its hits
# and within 5 ms
real root="~/piwa/kamjapowered/assets":
    #!/usr/bin/env bash
    set -euo pipefail
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    go build -o "$tmp/burk" .
    # ms prints burk index's time, "1.3s" or "12ms", in milliseconds
    ms() { awk -v d="$1" 'BEGIN { if (d ~ /ms$/) { sub(/ms$/, "", d); print d } else { sub(/s$/, "", d); print d * 1000 } }'; }
    out=$(XDG_CACHE_HOME="$tmp/cache" "$tmp/burk" index --root {{root}})
    echo "$out"
    read -r packs assets secs < <(echo "$out" | sed -E 's/^indexed ([0-9]+) packs, ([0-9]+) assets in (.*)$/\1 \2 \3/')
    fail=0
    if (( packs < 171 )); then echo "packs: $packs, want at least 171"; fail=1; fi
    if (( assets < 126181 )); then echo "assets: $assets, want at least 126181"; fail=1; fi
    if awk -v ms="$(ms "$secs")" 'BEGIN { exit !(ms > 8000) }'; then echo "full index: $secs, want at most 8s"; fail=1; fi
    again=$(XDG_CACHE_HOME="$tmp/cache" "$tmp/burk" index --root {{root}})
    echo "$again"
    if [ "$(echo "$again" | wc -l)" -ne 1 ]; then echo "refresh: printed changes, want only its counts on an unchanged collection"; fail=1; fi
    took=$(echo "$again" | sed -E 's/^indexed .* in (.*)$/\1/')
    if awk -v ms="$(ms "$took")" 'BEGIN { exit !(ms > 50) }'; then echo "refresh: $took, want at most 50ms"; fail=1; fi
    # the one index of these roots, named for them
    db=$(ls "$tmp/cache/burk/"index-*.db)
    # the search alone, through the use case: cmd/real_search_test.go
    BURK_REAL_INDEX="$db" BURK_REAL_SEARCHES="footstep*=167 door*=1281 tree=1855 =118037" \
        go test -count=1 -run '^TestRealSearch$' -v ./cmd/ || fail=1
    # the first screen of large images through /thumb, on a cold thumb cache,
    # with the cli's opener and with serve's zip pool,
    # within 1 s: cmd/real_thumb_test.go. the cache folder is the temp one;
    # go's build cache stays where it is
    root={{root}}
    GOCACHE="$(go env GOCACHE)" XDG_CACHE_HOME="$tmp/cache" BURK_REAL_INDEX="$db" BURK_REAL_ROOT="$root" \
        BURK_REAL_THUMB_PACK="assets/kenney-game-assets-all-in-1-3-7-0.zip" BURK_REAL_THUMB_TERM="texture" \
        go test -count=1 -run '^TestRealThumbs(Serve)?$' -v ./cmd/ || fail=1
    exit $fail
