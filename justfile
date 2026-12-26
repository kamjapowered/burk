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

# type-check view/ui with the tsc bun.lock pins (decisions/0028), installed by
# bun install --frozen-lockfile
ts:
    node_modules/.bin/tsc --noEmit -p view/ui

# bundle view/ui/src into the committed view/ui/static/app.js (main.ts) and
# viewer3d.js (viewer3d.ts, three.js, minified; decisions/0031)
js:
    bun build view/ui/src/main.ts --outfile view/ui/static/app.js
    bun build view/ui/src/viewer3d.ts --minify --outfile view/ui/static/viewer3d.js

# fail if a committed bundle is not what view/ui/src bundles to now
js-check:
    #!/usr/bin/env bash
    set -euo pipefail
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    bun build view/ui/src/main.ts --outfile "$tmp/app.js" > /dev/null
    bun build view/ui/src/viewer3d.ts --minify --outfile "$tmp/viewer3d.js" > /dev/null
    for bundle in app.js viewer3d.js; do
        cmp -s "$tmp/$bundle" "view/ui/static/$bundle" \
            || { echo "view/ui/static/$bundle is stale: run just js and commit it"; exit 1; }
    done

# bun test over view/ui
js-test:
    bun test ./view/ui

# the browser checks (decisions/0009): burk serve on synthetic packs, driven
# through the locked playwright-core in the chromium headless shell at
# BURK_CHROME (the binary or its chromium_headless_shell-<n> folder) and in
# firefox at BURK_FIREFOX (the binary or its firefox-<n> folder), each by
# default the newest one playwright installed. 8 test files run at once, to
# stay within 60 s
e2e:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ "$(uname)" = Darwin ]; then
        cache="$HOME/Library/Caches/ms-playwright"
    else
        cache="${XDG_CACHE_HOME:-$HOME/.cache}/ms-playwright"
    fi
    # newest prints the first hit of $2 in the installs named $1-<n>, newest
    # first: an install with no browser in it does not hide an older one
    newest() {
        while IFS= read -r install; do
            hit=$("$2" "$install")
            if [ -n "$hit" ]; then echo "$hit"; return; fi
        done < <(ls -d "$cache/$1"-[0-9]* 2>/dev/null | sort -Vr || true)
    }
    # firefox_in prints the executable firefox inside an install folder
    firefox_in() {
        for layout in firefox/firefox firefox/Nightly.app/Contents/MacOS/firefox; do
            found="$1/$layout"
            if [ -f "$found" ] && [ -x "$found" ]; then echo "$found"; return; fi
        done
    }
    # shell_in prints the executable headless shell inside an install folder
    shell_in() {
        for layout in linux64 mac-arm64 mac-x64; do
            found="$1/chrome-headless-shell-$layout/chrome-headless-shell"
            if [ -f "$found" ] && [ -x "$found" ]; then echo "$found"; return; fi
        done
    }
    chrome="${BURK_CHROME:-}"
    if [ -z "$chrome" ]; then
        chrome=$(newest chromium_headless_shell shell_in)
    elif [ -d "$chrome" ]; then
        chrome=$(shell_in "$chrome")
    fi
    if [ ! -f "$chrome" ] || [ ! -x "$chrome" ]; then
        echo "no chromium headless shell at BURK_CHROME=\"${BURK_CHROME:-}\" nor in $cache"
        echo "install it with: bun run playwright-core install chromium-headless-shell"
        exit 1
    fi
    firefox="${BURK_FIREFOX:-}"
    if [ -z "$firefox" ]; then
        firefox=$(newest firefox firefox_in)
    elif [ -d "$firefox" ]; then
        firefox=$(firefox_in "$firefox")
    fi
    if [ ! -f "$firefox" ] || [ ! -x "$firefox" ]; then
        echo "no firefox at BURK_FIREFOX=\"${BURK_FIREFOX:-}\" nor in $cache"
        echo "install it with: bun run playwright-core install firefox"
        exit 1
    fi
    BURK_CHROME="$chrome" BURK_FIREFOX="$firefox" bun test --parallel=8 ./e2e

# the docs: layout, line limits, links and paths (docs_check_test.go). the
# variable skips the tests that run this recipe
docs-check:
    BURK_DOCS_CHECK_NESTED=1 go test -count=1 -run '^TestDocs' .

# the gate: a milestone is done only when this is green
check: docs-check lint ts js-check js-test test e2e

# install burk into ~/go/bin
install:
    go install .

# release dry run: all platforms + the cask into dist/, nothing published.
# real releases: push a v* tag (see .goreleaser.yaml)
snapshot:
    HOMEBREW_TAP_TOKEN=unused goreleaser release --snapshot --clean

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
# within 10 s, at least the packs and entries the collection holds, a refresh of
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
    if awk -v ms="$(ms "$secs")" 'BEGIN { exit !(ms > 10000) }'; then echo "full index: $secs, want at most 10s"; fail=1; fi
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
