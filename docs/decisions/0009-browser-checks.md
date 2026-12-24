# 0009 — the browser is checked by playwright, through bun (2026-11-09, agreed)

**decision.** from the first page (m9), `just e2e` runs in `just check`: `go run
./e2e/gen` writes synthetic packs (generated images, audio, fonts, a nested zip) to
a temp root, `burk serve --root` starts on them, and `bun test e2e/` drives the
installed chromium headless shell through `playwright-core`, pinned in the import
(`playwright-core@1.56.1`). the browser's path is `BURK_CHROME`, defaulted by the
justfile to the newest `chromium_headless_shell-*` in playwright's cache (`~/Library/Caches/ms-playwright` on macOS, `~/.cache/ms-playwright` on linux).

**why.** the process is automated (`engineering/process.md`): without browser
checks every screen needs the owner to look at it. measured 2026-11-09: bun
installs an import with a version into its global cache when no `node_modules`
exists, and `playwright-core` drives the headless shell already on disk
(1243). no `package.json`, no `node_modules`, no browser download.

**what a check checks.** behaviour, not pixels: the grid renders tiles for the
results, scrolling 10k synthetic assets keeps the dom small, a tile opens its
asset page, audio plays and seeks (range requests), a font renders, a licence is
confirmed, an export lands in a temp game. screenshots are written for the owner
and the reviewer, never compared.

**consequences.** the gate needs the headless shell on the machine. `just e2e`
says how to install it when it is missing.

**revisit if** the checks get slow (over ~20 s) or flaky: then fewer, broader ones.

**amendment (2026-11-09, proposed).** measured at m9 with bun 1.4.3: `bun test`
never installs a versioned import, only `bun run` does. so `bun test e2e/` starts
burk and runs each browser step as `bun run e2e/drive.ts`, which imports
`playwright-core@1.56.1`. still no `package.json`, no `node_modules`, no download.
