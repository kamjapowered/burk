# 0009 browser checks run with playwright through bun (2026-11-09, agreed; amended 2026-12-24)

decision: `just e2e` runs in `just check`: `go run ./e2e/gen` writes synthetic packs (images, audio, fonts, nested zip) to a temp root, `burk serve --root` starts on them, and `bun test --parallel=8 ./e2e` drives Playwright's Chromium headless shell (`BURK_CHROME`) for the full suite and Firefox (`BURK_FIREFOX`) for core flows, using `playwright-core` from the locked `package.json` (`decisions/0028`). Each browser defaults to the newest install in Playwright's cache (`~/Library/Caches/ms-playwright` on macOS, `~/.cache/ms-playwright` on Linux).

why: automated browser checks verify real DOM, range-request audio seeking, font rendering, licences, and export without manual inspection on every change. Each e2e test file shares one browser instance so the full suite stays within the 60 s budget.

consequences: the gate requires `bun install --frozen-lockfile` and installed Chromium headless shell + Firefox binaries. `just e2e` prints install hints when either browser is missing. screenshots are written to a temp folder for inspection, never pixel-diffed.
