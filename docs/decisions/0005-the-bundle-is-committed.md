# 0005 — tsc through bunx, the bundle committed (2026-11-09, agreed)

**decision.** `bun build` bundles `view/ui/src/main.ts` into `view/ui/static/app.js`,
which is committed and embedded. type-checking is `bunx -p typescript@7.0.2 tsc
--noEmit -p view/ui`, pinned, run by `just check`. `just js-check` fails when the
committed `app.js` is stale, as sike's css-check and kamawan's js-check do.

**why.** measured 2026-11-09: `bun build` bundles a file with a type error without
a word; it strips types, it does not check them. the brief chose typescript so "a
compiler catches the agent's mistakes before the browser does", which needs `tsc`.
`bunx` keeps typescript in bun's global cache, so no `node_modules` and no
`package.json` appear in the repo. committing `app.js` keeps `go build` and `go
install` working with go alone.

**consequences.** after touching `view/ui/src`, `just js` before committing, or the
gate goes red. the typescript version is bumped by hand in the justfile
(since `0028`, in `package.json`).

**revisit if** bun gains a type-checker, or the bundle grows past what a diff can
carry (three.js stays vendored and separate, not bundled into `app.js`).
