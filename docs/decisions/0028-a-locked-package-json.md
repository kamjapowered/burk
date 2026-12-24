# 0028 a locked package.json (2026-12-24, agreed)

decision: the repo may hold a minimal locked `package.json` and `bun.lock`, with `node_modules` gitignored, for dev tools and later `three`. it lands in `m18.4` and replaces the no `package.json` consequence of `0005`.

why: pinned versions in a lockfile are checkable, and versions pinned in imports and recipes are not.
