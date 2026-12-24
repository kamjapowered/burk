> **archive — read-only.** finished milestones, as they were written and shipped.
> the open plan is `docs/roadmap.md`; decisions are `docs/decisions/`.

# milestones

## phase a — the index

stop at the end: the owner runs `burk index` and `burk packs` on the collection.

### m0 — skeleton
- [x] `go.mod` (`module burk`, the system go), `main.go`, `burk --version` prints
  the version, `burk` alone prints help
- [x] `justfile`, `GOWORK=off` exported: `run`, `test`, `lint` (gofmt, vet),
  `check`, `install`, `untouched <sha>`
- [x] `domain/arch_test.go` (`decisions/0001`): fails on a forbidden import,
  proven by a test of `importViolation` on each forbidden path
- [x] `domain/model/kind.go`: every extension in the brief maps to its kind; an
  unknown one is `other`; case-insensitive

new: `go.mod`, `main.go`, `cmd/root.go`, `domain/model/kind.go`,
`domain/arch_test.go`, `justfile`, `README.md`

built (2026-11-09): tests `7c701d4`, code `m0: skeleton`. cobra v1.10.2 is the
only module. `just check` is lint + `go test -race`, 1.6 s uncached.
decided: the version is the one go stamps from git into the binary
(`v0.0.0-<date>-<sha>[+dirty]`, a tag once there is one), `dev` under `go run`; no
ldflags. `burk` alone runs `Help` (cobra drops usage from a root that cannot
run). `burk <unknown>` is an error. `just untouched` diffs the tester's matching
files between `<sha>` and the working tree, so uncommitted edits count.
deferred: `tsc`, bundle freshness, `bun test` and browser checks join `just check`
with the milestones that bring ts (m8) and screens. no `cmd/wire.go` yet: nothing
to wire. nothing to try on the real collection in m0. review: usage errors
now end in `run burk --help`. `justfile_test.go:44` only checks that the word
`export` appears, a weak test of "GOWORK exported"; the justfile does export it.

### m1 — packs
- [x] `config.json` is read (`adapter/conf`, paths resolved in `cmd/paths.go`, `~`
  expanded); a missing file says how to write one; `--root` replaces the roots
- [x] two roots with the same folder name are refused, naming both
- [x] the pack rules in `domain/pack` over an `fs.FS`: every zip at any depth is a
  pack; every top-level folder is a pack, minus the zips inside it; loose files at
  the top form a pack named after the root; an empty root has no packs
- [x] keys and names as in the technical design
- [x] `adapter/packfs` opens a folder and a zip as `fs.FS`
- [x] `burk packs` (text, `--json`): key, name, kind (zip, folder, loose), size

built: `model.NewRoots`, `pack.Find` (one `fs.WalkDir`, sorted by key),
`conf.ReadConfig`, `packfs.Open` (`os.DirFS` or `zip.OpenReader`),
`text.Packs`/`PacksJSON`, `cmd/paths.go` (config at `os.UserConfigDir`, so
`$XDG_CONFIG_HOME` is honoured), `cmd/wire.go` (`findPacks`: packfs, then `pack.Find`).
decided:
- a top-level folder of only zips has no folder pack, like a root of only zips
- `.zip` matches in any case; the name drops the extension as spelled (`A.ZIP` → `A`)
- hidden files and folders are files and folders like any other: no special case
- a relative root resolves against the working folder; a missing root, or a root
  that is not a folder (a zip), is an error naming it: fix config.json or `--root`
- only regular files count: symlinks are not followed. tests: `cmd/roots_test.go`,
  `domain/pack/decided_test.go`
real collection, 2026-11-09, `burk packs` on `~/piwa/kamja/assets`: 43 packs, 39 zip
(matches the brief), 3 folder (`OST_flac`, `kamjapowered`, `kevin-macleod`), 1 loose
(1.31 GB: the mp4s, the appimage, `coupon-codes.txt`, `LICENSE.md`). 2 ms warm.
deferred: zips nested in zips (`!/` keys) to m2's index; `findPacks` is a use case
in `cmd/wire.go`, it moves to `domain/service` when m2 brings service and port;
sorting is byte order, so upper-case names come first.

### m2 — the index
- [x] `adapter/store`: `schema.sql` embedded, fts5, wal, busy timeout; a db with
  another `user_version` is rebuilt (`decisions/0002`)
- [x] every entry is listed: zip entries from the table of contents, loose files,
  nested zips opened from memory and indexed as their own packs
- [x] `.rar`, `.7z`, `.unitypackage` are listed as `archive`, never opened
- [x] each row: id (`decisions/0003`), locator, kind, size, crc32 (zips)
- [x] a duplicate id fails the index, naming both locators
- [x] `burk index` indexes everything and prints packs, entries, time
- [x] `just real` prints the spike's numbers

built: tests `b33f1d7`, code `m2: the index`. `packfs.Opener` (a zip on disk read
through its file, a nested one read whole into memory), `store` (contentless fts5
over name, folders, pack name, keyed by `assets.seq`; `_txlock=immediate` so a busy db waits at begin),
`service.Index.Run`, `service.FindPacks` (m1's `findPacks`, now on `OpenRoot`).
decided:
- ids are lower-case crockford base32, as `decisions/0003`'s `k7q2m4xw9d`
- a nested zip is a pack of its own, never an asset of its parent, like m1's
  folder rule; at any depth: kenney holds 10 zips two deep (`Samples/*.zip`)
- a zip entry is opened by its table-of-contents name: one kenney zip has a cp437,
  non-utf-8 name (`Roguelike Pack (15…)`) that `fs.ValidPath` refuses. paths are
  stored as their raw bytes
- a zip listing one path twice fails the index, naming the locator (not an id
  collision). `assets.seq` is an explicit integer key, fts5's rowid, so a VACUUM
  cannot renumber it (schema version 2)
real, 2026-11-09, `just real`: `indexed 105 packs, 118084 assets in 1.3s` (43 + 52
nested + 10 two deep). budgets stay the spike's (≥ 95, ≥ 118,037): it opened one level.
deferred: `burk packs` lists no nested packs; removing gone packs (and those of a
root no longer scanned) and loose crc32 to m3; decoding cp437 names for display.

### m3 — refresh
- [x] each pack and loose file keeps its size + mtime; a run re-indexes only what
  changed, removes what is gone, adds what is new (`decisions/0004`)
- [x] loose files get their crc32 on first read, again when their mtime changes
- [x] every command refreshes first; an unchanged collection refreshes in under
  50 ms on the real collection (`just real`)
- [x] `burk index` prints what changed; `--full` rebuilds
- [x] a `search` during a refresh waits, it does not fail (two connections, test)

built: tests `30d9b2e`, code `m3: refresh`. `pack.Scan` (one walk: packs with their
stamps; `Find` sits on it), `service.Index.Run(roots, full)`, store schema 3 (`mtime`
on packs and assets, a count per pack), `Stamps`, `ReplaceStamped`, `RemovePacks`,
`Counts`, `Clear`; `cmd/refresh.go` for `index` and `packs`.
decided:
- the index mirrors the roots of the run: a `--root` one-off scan removes the
  configured roots' packs; they come back on the next normal run
- loose archives get no crc32: they are never opened
- a first index (and `--full`) prints only the counts line
- `store.Open` checks the version again inside `BEGIN IMMEDIATE` and rebuilds by
  dropping tables there, not deleting the file; the wal switch retries on busy
- other commands print the refresh to stderr only when it read or removed a pack
- a zip's row and stamp commit after its nested zips, so a stopped run is redone
real, 2026-11-09, `just real`: full `indexed 105 packs, 118084 assets in 1.43s`
(m2: 1.3 s; the loose crc32s read 1.3 GB, warm cache), unchanged refresh **1 ms**,
one line. `just check` 6 s.
deferred: crc32 reads are serial; a cold first run reads the loose 1.3 GB from
disk. `burk packs` still lists no nested packs. decisions/0002 says "deleted",
the db is now emptied in place: the wording waits for the owner. the tester's
`cmd/refresh_test.go` is 456 lines, over the ~300 limit, left as is.

### m4 — metadata
- [x] `adapter/probe`: width and height from png, jpg, gif headers and svg's
  `width`/`height` or `viewBox`
- [x] duration from wav, flac, ogg (vorbis, opus), mp3 (xing/vbri, else bitrate),
  within 50 ms of the true length on generated files
- [x] a file probe cannot read keeps its row, without metadata, and is counted
- [x] measured on the real collection: inline if the full index stays under 3 s,
  else audio in a second pass that `serve` starts; the number goes in this entry

built: tests `b7841c5`, code `m4: metadata`. `probe.Prober` (stdlib
`DecodeConfig` for png/jpg/gif, `encoding/xml` for the svg root, hand-written
wav, flac, ogg, mp3 framing); `service.Index.WithProber`, a zip's entries probed
in parallel (`domain/service/meta.go`); schema 4 (`width`, `height`,
`duration_ms`); `zipFS.Open` falls back to the raw toc name (cp437 entries).
decided:
- **inline.** real, 2026-11-09, `just real`: full index **2.05 s** with probing
  (serial it was 5.3 s: 74k png 1.5 s, 2,287 ogg 1.5 s), unchanged refresh 1 ms
- an ogg is walked page by page to its last granule, seeking when it can; every
  zipped ogg is deflated, so 307 MB are inflated on a full index
- `WithProber`, not a third `NewIndex` argument: m3's `refresh_interrupted_test`
  calls `NewIndex` with two
- svg sizes in mm, em or % fall back to the viewBox; mp3 cbr counts from its
  first frame to the file's end (an id3v1 tag adds ~8 ms)
- a length is computed in float, and one ≤ 0 or over 24 h is unreadable: a
  corrupt count cannot overflow into the index 
real: 784 unprobed (kenney svgs with no size nor viewBox); full 2.06 s after
review. ffprobe: flac, ogg, wav to the ms; a cbr mp3 25 ms long; a png 210×244.
deferred: probe errors are counted, never listed; only `burk index` prints the
count (`packs` does not).

owner's review (2026-11-09): `burk index` and `burk packs` look right. decisions/0002
reworded (emptied in place). left as they are: cp437 names stored raw; the weak
`GOWORK` export test and the 456-line `cmd/refresh_test.go`. the owner moves the
videos and the appimage out of `assets/` instead of burk checksumming in parallel.

### m4.1 — svgs without a size
- [x] an svg with neither `width`/`height` nor a `viewBox` keeps its row with no
  size and is not counted as unreadable; a malformed svg still is
- [x] `just real` no longer reports the 784 kenney svgs

touch: `adapter/probe/`, `domain/service/`

built: `svgRootSize` returns no size and no error when the root has no usable
width/height and no `viewBox` attribute. still errors: a `viewBox` present but
unreadable, a root that is not `svg`, text that is not xml. `domain/service/`
needed no change: it already stores an empty meta as nulls and counts errors only.
numbers (2026-11-09, `just real`): 105 packs, 118,084 assets in 2.22 s, refresh
1 ms, and no `kept … without metadata` line on stderr: no file is counted now.
decided: nothing new. deferred: nothing.

### m4.2 — nested packs in `burk packs`
- [x] `burk packs` (text and `--json`) lists every pack the index holds, nested
  zips included (`<zip>!/<path>.zip`), 105 on the real collection
- [x] nested packs are kind `zip`; sorted by key as today

touch: `cmd/packs.go`, `view/text/packs.go`, `domain/service/`

built: `burk packs` refreshes, then lists `service.Index.Packs`, which reads
`port.Index.Packs` (the store's, sorted by key). `cmd/refresh.go` gained
`withIndex` so both run on one open index. `service.FindPacks` and `findPacks`
are gone: nothing called them. `view/text/packs.go` needed no change.
numbers (2026-11-09, temp cache, `--root ~/piwa/kamja/assets`): 105 lines, 62
of them `!/`, all `zip`; `--json` 105 packs; byte-sorted. `just real`: 105
packs, 118,084 assets in 2.09 s, refresh 1 ms.
decided: one global byte-order sort by key across roots, not root by root
(orchestrator). deferred: nothing.

## phase b — the agents' cli

stop at the end: the owner tries search, info and an export into a scratch game.

### m5 — search and info
- [x] `burk search <terms> [--type] [--pack] [--limit]`: fts over name, folders and
  pack name, `_` and `-` split words, prefix with `*`
- [x] `--pack` matching several packs is an error listing their keys
- [x] `burk info <id>` and `burk info <pack>`
- [x] plain text and `--json`, golden files for both
- [x] errors on stderr, non-zero exit, saying what to run next
- [x] `footstep*`, `door*` and `tree` on the real collection return the spike's
  counts or more, each under 5 ms

built 2026-11-09: `domain/service/search.go` (`NewQuery`, `Search`, `Info`),
`adapter/store/search.go`, `cmd/search.go`, `cmd/info.go`, `view/text/assets.go`;
`port.Index` grew `Search`, `Asset`, `KindCounts`; `model.Query`, `model.Term`,
`model.Kinds()`. commands share `refreshThen` (`cmd/refresh.go`).
decided (orchestrator): terms are words joined by AND, split where the tokenizer
splits; each word is quoted for fts5, only a trailing `*` passes through, so no
input is fts syntax. no hits: exit 0, empty output. `--limit` 50 by default, at
least 1. `--pack` is a key or a name, exactly; a nested zip is not in its parent.
search needs a word. sorted by fts rank, then path, then id. `burk info` tries an
id first, then a pack.
numbers (`just real`, 2026-11-09, 16 cores, warm cache, search alone, best of 5):
`footstep*` 167 hits 0.62 ms, `door*` 1,286 2.9 ms, `tree` 1,856 2.6 ms. the
spike's 0.2 ms was a bare fts count; ranking every match is most of the time.
full index 2.1 s, refresh 1 ms.
deferred: keyset pages on `(rank, id)` go with the grid (m9–m10).

### m6 — licences
- [x] candidates ranked in `domain/pack/licence.go` (names, depth, extensions, as the
  technical design says)
- [x] `burk licence <pack> --file <path> [--label]` and `--none [--label]` write
  `licences.json`, which survives a deleted cache
- [x] `burk info <pack>` shows the confirmed licence, or the candidates
- [x] `burk packs --unlicensed` lists packs with no confirmation

built 2026-11-09: `domain/pack/licence.go` (`LicenceCandidates`),
`domain/service/licence.go` (`Confirm`, `Unlicensed`; `Info` adds the licence),
`domain/port/licence.go` (`port.Licences`, wired by `Index.WithLicences`),
`port.Index.Paths` (a pack's paths from the index, no zip opened),
`adapter/conf/licence.go` (`LicenceFile.Update`: flock on `licences.json.lock`
across read, temp file + rename; unknown fields refused),
`cmd/licence.go`, `--unlicensed`, `view/text/licence.go`.
decided (orchestrator): depth outranks the word; only the base name counts;
files with no extension and `.htm` are candidates (tests in
`domain/pack/licence_bare_test.go`); the lock and strict reading
(`adapter/conf/licence_update_test.go`). builder: extension order `.txt`, none, `.md`,
`.pdf`, `.html`, `.htm`; flag errors are checked before the refresh.
numbers (2026-11-09, real collection, temp cache and config): 105 packs, all
unlicensed; **81 have no candidate** (34 top-level: pizza doggy, psx, ost packs…;
47 kenney nested zips), 24 have some; kenney lists 257 (`Readme.html` first).
`burk info` on kenney 0.07 s. review round 1: 20 parallel `burk licence --none`
→ 20 exits 0, 20 entries (before: 15). `just real`: index 2.1 s, refresh 1 ms, searches
0.6 / 2.9 / 2.7 ms.
deferred: a confirmed file that later disappears from its pack is not detected.
found, not fixed: `--json` turns a non-utf-8 key into U+FFFD (`Roguelike Pack`).

### m7 — export
- [x] the plan as a pure function: selection × manifest × disk → `new`, `already
  there`, `conflict`
- [x] `burk export <game> <id>... [--to] [--dry-run]` copies into
  `games/<game>/assets/<dir>/`, refuses a game folder that does not exist
- [x] `burk.json` written, `burk.md` regenerated from it, `LICENSE.md` never
  touched (`decisions/0006`)
- [x] `burk export <game>` alone restores whatever is missing or changed
- [x] tried only into a temp games folder

built 2026-11-09: `domain/service/export.go` (`Plan`), `export_run.go` (`Index.Export`),
`export_copy.go` (copy checked against the index); `model.CheckFile`; `port.Games`;
`adapter/gamedir` (flock on the game folder for the whole run, temp file + rename,
symlinked folders resolved, `burk.json` read strictly); `cmd/export.go`, `gamesPath`.
decided (tester): kind folders; a manifest asset stays at its file; an identical
hand-placed file is adopted; any conflict refuses all, naming `--to`. (orchestrator,
`cmd/export_decided_test.go`): `other`/`archive` need `--to`; every run refreshes the
licences; a gone asset fails naming its locator, rest restored, entry kept; no
`burk.json` prints nothing; no `--root`. (review 1, `cmd/export_hostile_test.go`,
`service/export_check_test.go`; review 2, `cmd/export_reserved_test.go`): every file
passes `CheckFile` (valid fs path, first element never `burk.json`/`burk.md`/
`LICENSE.md` in any case) on `--to` before the refresh, in the plan, on reading
`burk.json`, and in `Write` on the path resolved through symlinks; the lock is a flock on `games/<game>/` itself, not a lock file, as the
tester's tests forbid any new file on a refused or dry run; `already there` compares
the disk to the manifest's crc32, which is the one burk computed copying (archives
have none in the index). (builder): a dry-run conflict exits 1.
numbers (2026-11-09, temp config/cache/games): 3 real assets in 0.09 s, again all
`already there`, a deleted one restored; hostile entries refused, nothing written;
6 parallel exports → 6 entries. `just real`: 2.0 s, 1 ms, 0.6 / 2.7 / 2.6 ms.
deferred: `Sums` reads every manifest file whole each run (fine at a game's scale).

owner's review (2026-11-09): `burk search footstep*` needs quoting in zsh. kept:
licence candidates by depth, export from an unconfirmed pack, a missing licence
file undetected, the smaller m5–m7 choices. new milestones m7.1–m7.4 below.

### m7.1 — a game by name or path
- [x] `burk export <game>`: a plain name is looked up in the config's `games`
  folder; a path (holds a `/` or is `.`, `~` expanded) is the game folder itself
- [x] the game folder must exist either way; the error names the path it tried
- [x] `README.md` shows search terms quoted (`'footstep*'`): zsh globs them

touch: `cmd/export.go`, `cmd/paths.go`

built 2026-11-09: `cmd/export.go` gameFolder resolves a path (`~`, then against
the working folder) to an absolute folder and skips `gamesPath`; a name keeps
it. `CheckExportArgs` takes a name or a clean absolute path; `gamedir.Games.Open`
uses an absolute name as the game folder. CheckFile, the lock and the symlink
guards are unchanged. `cmd/paths.go` needed no change. tried on the real roots
with a temp config, cache and games: by name, `./mygame`, `.` restoring, all ok.

decided: `..` stays refused (not a path by the rule; as a name it leaves the
games folder), `../x` works as a path. `--json` `game` is the absolute folder
for a path, the name for a name.

deferred: nothing.

### m7.2 — `--pack` includes nested zips
- [x] `burk search --pack <zip>` matches the zip's assets and those of every zip
  nested in it, at any depth; a nested pack's own key narrows to it and its own
  nested zips
- [x] `--pack` by a name that several packs share is still an error listing keys

built: `adapter/store/search.go` searchWhere filters `a.pack = key OR a.pack in
[key!/, key!0)`, a byte range, so `_`, `%` in a key are no wildcards and a sibling
like `inner.zip.zip` is not nested. findPack unchanged; comments, technical design
(search) and README state the rule.
decided: no new index, no schema bump. fts still drives the plan (`SCAN assets_fts`,
then the assets rowid); the count with `--pack` took 6.5 ms vs 5.2 ms before in the
sqlite cli, 2026-11-09.
deferred: nothing.
numbers (2026-11-09, temp index, 105 packs, 118084 assets): `burk search 'tile*'
--pack kenney-game-assets-all-in-1-3-7-0 --json` total 23046 at b75e043, 24675 now.
`just real`: index 2.01 s, refresh 1 ms, footstep* 167 in 0.6 ms, door* 1286 in
2.7 ms, tree 1856 in 2.5 ms. `just check` green.

### m7.3 — cp437 names decoded
- [x] a zip entry without the utf-8 flag whose name is not valid utf-8 is decoded
  from cp437 when indexed; keys, paths and `--json` are valid utf-8
- [x] the kenney `Roguelike Pack (15?)` key round-trips through `burk packs --json`
  into `burk info` (`just real`)
- [x] export still reads the entry by its raw name

built: `adapter/packfs/cp437.go` decodeCP437 with a 128-rune table for 0x80–0xff.
`opener.go` newZipFS maps each decoded name to its raw entry, once per zip;
Entries lists the decoded name, Open resolves it to the raw entry first, so
probing, export and nested zips open by the decoded name. store.Version 4 → 5.
decided: decode only when flag 0x800 is clear and the name is not valid utf-8 (old
tools often write utf-8 without the flag). assets under a decoded name get new ids
(their locators changed); no manifest held the raw names (0002, 0003).
deferred: nothing.
numbers (2026-11-09, temp cache, config and games, 105 packs, 118084 assets): the
byte was 0x9e, so the key reads `…/Roguelike Pack (15₧)/Roguelike Pack (15₧).zip`.
`packs --json` has 0 U+FFFD; the key works in `info --json` (5 assets) and
`search 'tile*' --pack`; `roguelikeSheet_magenta.png` exported with crc32
9f50e41c, the same in the file and burk.json; grep reads `burk packs` as text.
`just real`: index 2.03 s, refresh 1 ms, footstep* 167 in 0.6 ms, door* 1286 in
2.7 ms, tree 1856 in 2.5 ms. `just check` green.

### m7.4 — tags (`decisions/0011`)
- [x] `burk tag <id|pack> <word>... [--remove]` writes `tags.json`, locked, strict
- [x] tag words match in `burk search`; `--tag <word>` filters; `burk info` shows them
- [x] a pack tag applies to all its assets; tags survive a deleted cache

new: `domain/service/tag.go`, `cmd/tag.go` · touch: `adapter/conf/`, `adapter/store/`

built: `model.TagWord`; `conf.TagFile` (flock on `tags.json.lock`, temp + rename,
shared with licences as `lockFile`/`replaceFile`); `service.Tag`, `retag`, Info's
tags; fts gains a `tags` column, packs a `tags_fingerprint`, store.Version 5 → 6;
`store.Retag`, `TagFingerprints`; `--tag` is `tags : "<word>"` in the match.
decided: (the orchestrator) a hand edit takes effect on the next command: `Run`
ends with `retag`, which reads `tags.json`, hashes the entries that apply to each
pack (its own, its enclosing packs', its locators') and rewrites the fts rows of
only the packs whose fingerprint differs. a pack the scan writes gets its tags
and fingerprint in the same write (`Stamped.Tags`), so it is never written twice.
`burk tag` retags too, so it pays the rewrite, not the next search. a pack gone
before its retag is skipped. tester's decisions as briefed.
review 1: durations print from whole ms (`3.97s`, not `3.9699999999999998s`);
`--remove` with no word says `burk tag X ui --remove`; tests in new files.
deferred: `--orphans` (0011); no stderr line for a retag.
numbers (2026-11-09, temp cache and config, 105 packs, 118084 assets): tagging
400-sounds-pack 0.09 s, an asset 7 ms, kenney 3.7.0 (105,484 assets with its
nested zips) 1.27 s. `--tag bigpack` 105,484 hits, 0 in the 3.4.0 pack; a hand
edit of tags.json found at once; unchanged refresh 1 ms with tags.json present.
`just real`: index 2.01 s, refresh 1 ms, footstep* 167 in 0.6 ms, door* 1286 in
2.8 ms, tree 1856 in 2.6 ms; with kenney tagged, index 2.03 s (3.38 s while a full
index wrote tagged packs twice). `just check` green, `just untouched f9264da` clean.

## phase c — the visualizer, m8–m14

archived 2026-11-10, when the ui rebuild (m15.1–m15.7) began; the phase ends with
the pilot (m15).

### m8 — the ts pipeline
- [x] `view/ui/tsconfig.json` (strict), `just ts` (tsc via bunx), `just js`,
  `just js-check`, `just js-test`, all in `just check` (`decisions/0005`)
- [x] `just ts` fails on a type error, proven once by the tester with a broken
  fixture outside `src/`
- [x] `dom.ts`'s `h()` with its tests

new: `view/ui/tsconfig.json`, `view/ui/src/main.ts`, `view/ui/src/dom.ts`,
`view/ui/src/dom.test.ts`, `view/ui/src/dom_attrs.test.ts`, `view/ui/src/bun-test.d.ts`, `view/ui/static/app.js`
touch: `justfile`

built (tests be851c1): `h()` reads `document` per call; a function under an
on- attr is a listener, a function under any other name throws, the rest goes
through `setAttribute`; a string under an on- attr throws (it would be an inline script), checked before anything is built, `dom_attrs.test.ts`; string children are text nodes. `js-check` bundles to a
temp file and compares bytes (the bundle is byte-identical across runs and
output paths). no `package.json`, `node_modules` or lockfile appear.
decided: the test files are type-checked too. `bun-test.d.ts` declares by hand
the `bun:test` surface the tests use (describe, test, expect and its matchers,
beforeEach, afterEach); no bun-types package. the `*.test.ts` exclusion is gone
from tsconfig.
numbers (2026-11-09): `just ts` ~0.15 s; `just check` 13.4 s with a cold go
test cache, 2.7 s warm.
deferred: nothing. not tried on the real collection: m8 reads no pack.

### m9 — serve
- [x] `burk serve [--addr]`: loopback only, other hosts refused, writes only as json
  (`decisions/0007`)
- [x] `/api/search`, `/api/assets/{id}`, `/raw/{id}` (lru, `ServeContent`, range
  requests), the app's files embedded
- [x] `api.go` and `api.ts`, and `contract_test.go`
- [x] the page: a search bar and results as a list
- [x] `just e2e` (`decisions/0009`): synthetic packs, the page searches and lists

new: `cmd/serve.go`, `view/http/`, `view/ui/embed.go`, `view/ui/src/api.ts`,
`view/ui/src/results.ts`, `view/ui/static/index.html`, `view/ui/static/style.css`,
`domain/service/preview.go`, `domain/port/cache.go`, `e2e/`
touch: `adapter/packfs/` (lru.go, opener.go: stored entries seek), `domain/service/` (search, export_copy), `cmd/wire.go`, `justfile`

built (tests 96a2b51): `view/http` is `server.go` (mux, guard, app files) and `routes.go` (api, /raw, the mime table); `Raw` reads through `packSource`, shared with export: within the lru's budget whole into a buffer of the index's size, keyed by locator, size and crc32, both checked, gets of one key at once sharing one load; over it never whole: a loose file (`*os.File`) or a stored entry (`io.SectionReader` at `DataOffset`, packfs) seeks, a deflated entry streams 200 with `Accept-Ranges: none`. `burk serve` listens before its refresh, prints the url, stops on ctrl-c. `main.ts` keeps its state inside `boot()`: bun bundles top-level names as globals, and `status` became `window.status`.
decided: `--addr` takes only `127.0.0.1:<port>`, `[::1]` refused too (the guard knows only localhost and 127.0.0.1). an unknown `pack=` is a 400 through `service.ErrNoPack`; a db failure a 500. the 256 MB cap is `rawCacheBytes` in `cmd/wire.go`. serve refreshes at start and before each `/api/search` and `/api/assets` (one at a time, a mutex), never before `/raw`. every `/raw` answer carries `sandbox; default-src 'none'`, not only svg and html. the guard checks the host, not the port.
the review's memory bug (a 600 MB loose wav: each range read it whole, rss 1.34 GB, 6 at once 7.9 GB) fixed in the amended commit; tests in `lru_flight_test.go`, `opener_stored_test.go`, `raw_cap_test.go`.
numbers (2026-11-09, real collection, temp cache): serve's cold start 2.07 s (105 packs, 118,084 assets); `/api/search?q=door*` 4 ms over curl, refresh included, 1,286 hits; `/raw` of a nested zip's ogg first 1.5 ms, cached 0.25 ms; a Range gave 206 `bytes 100-199/43721`; Host evil.example 403. generated 600 MB loose wav, 6 ranges at once: rss 17 → 23 MB, each 0.2–0.3 ms; whole 90 ms. `just real` after the opener change: index 2.0 s, refresh 1 ms. `just e2e` 1.8 s (4 tests); `just check` 16 s, go test cache partly warm.
deferred: seeking in a deflated entry over the cap (it restarts from the top). a pack name several packs share is still a 500, not a 400. the api's error texts are the cli's (`--type`, `--limit`).

### m10 — the grid
- [x] `grid.ts`: fixed tiles, only visible rows in the dom, pages fetched near the
  end; its arithmetic tested
- [x] kind chips, pack filter, the keyboard (`design/ui.md`)
- [x] e2e: 10k synthetic assets scroll to the end with under 500 tiles in the dom

new: `view/ui/src/grid.ts`, `grid.test.ts`, `bar.ts`, `tile.ts`; tests `cmd/search_after_test.go`, `adapter/store/stale_test.go`, `view/http/stale_test.go`, `view/ui/src/grid_stale.test.ts`, `api_stale.test.ts`
touch: `adapter/store/` (search, schema v7: `generation`), `view/http/`, `view/text/assets.go`, `cmd/search.go`, `view/ui/`, `e2e/`; `results.ts` gone

built (tests 8632352): the store pages keyset on (rank, path, id), fetching one hit more than the page to know
whether a `next` follows; the cursor is base64url of `{g,r,p,i}`, anything else `model.ErrBadCursor`. `g` is the
index's generation, one row bumped in the same transaction as every write to assets or fts rows, seeded with the
build's unix ns; a cursor of another generation is `model.ErrStaleCursor` (http 409; the cli says search again).
`/api/search` takes `after=`, answers `next`; `GET /api/packs` → `[{key,name}]` by key. `burk search --after`,
`--json` prints `next`. the grid: tiles 128×160 gap 8 in a `.grid-rows` as tall as the loaded rows, 2 rows overscan,
pages of 200 fetched 6 rows ahead, one fetch at a time, a page for an older search dropped; on a stale cursor it
starts over from page one, keeping the selected index. tile faces are `tile.ts`'s (an image `/raw/<id>`, audio its
duration, a font "Aa", else the extension). `main.ts` routes `/` and a stub `/a/<id>`; keys global, not in fields.
decided: keyset `(rank, id)` became `(rank, path, id)` (technical-design.md fixed). the filter state lives in the url
(`/?q=&kind=&pack=`), pushState per change, popstate re-renders. backend first: the cli gained `--after` and `next`,
goldens unchanged. tags get no chip yet (m13). review round 1: stale cursors (a refresh moved bm25 ranks, so the
next page skipped hits) answered by the generation; grid.ts split (tile.ts) to 298 lines.
numbers (2026-11-09): `just e2e` 7.5 s (9 tests; the tester's 44 s was stubs timing out), under 0009's 20 s;
`just check` 23 s. `just real`: index 2.04 s, refresh 1 ms, door* 2.8 ms. `burk serve`, real collection,
`/api/search?q=tile*&limit=200` (24,791 hits) following `next`: page 1 43 ms, 2 44 ms, 25 41 ms, 50 40 ms, none stale;
flat: the cost is ranking every match (the pre-m10 binary takes the same 40 ms). `/api/packs` 1.3 ms.
deferred: plain text's "n more" counts from the first hit, not the cursor. back from `/a/<id>` searches again from
the top. the stub asset page.

### m11 — thumbnails
- [x] `/thumb/{id}`: both sides ≤ 256 px served raw; larger scaled nearest-neighbour
  and cached in `~/.cache/burk/thumbs`
- [x] a cached thumbnail is served without decoding the source again
- [x] the kenney pack's first screen loads in under a second (`just real`)

new: `adapter/thumb/`, `domain/service/thumb.go`, `domain/port/thumbs.go`, `domain/model/thumb.go`
touch: `domain/service/preview.go` (`rawOf`), `adapter/packfs/` (opener.go, pool.go), `view/http/`, `view/ui/`, `cmd/` (paths, serve), `justfile`

built (tests 0808f4e): `thumb.Cache`: a lock per key; `<key>.png` served only with the png signature, else made
again; the source read whole, `DecodeConfig` by extension (png, jpg, gif), refused when pixels × bytes a pixel of
its colour model (8 for 16-bit, 1 paletted) pass `MaxBytes` 256 MB; decoded, centre-sampled, temp + sync + rename;
paletted stays paletted, the rest nrgba (transparency kept); never enlarged. `Index.ThumbContext` (http's; `Thumb`
is it with no deadline): not an image → `ErrNoThumb`; svg or both sides ≤ 256 → `Raw`; else key `<crc32>-<size>`,
source via `readAsset` (not the lru), a loose image without crc32 read first to key it. two decodes at once
(`thumbDecodes`, a channel): the turn is taken in `open`, after the source is read, so a kept thumb never waits,
and a request whose context ends leaves the queue. `/thumb/{id}` + fallback, `ErrNoThumb` 404, sandbox csp.
`thumbsDir`, `newThumbs`; tile.ts `/thumb/<id>`, its extension on an error. zips: `zip.Reader.Open` sorted the 541 MB kenney zip's file list per read (1.85 s a screen); `zipFS.Open` looks
names up in a map built once (0.74 s). serve reads through `packfs.Pool` (the brief's "all zips stay open"): each
zip on disk kept by path, reopened when its size or mtime changes, dropped when gone (checked on each root open),
closed with its last handle and when serve stops; nested zips not kept; wired only in serve (`withIndexOver`).
`just real` runs `TestRealThumbs` (the tester's, cli opener) and `TestRealThumbsServe` (new, the pool), term
`texture` (86 of 100 over 256 px). new tests: `pool_test.go` (packfs, http), `thumb_budget_test.go`,
`thumb_turns_test.go`. `adapter/thumb/thumb_test.go`'s 450 lines are the tester's, left as is.
decided: webp, bmp are not image kinds (m0), never reach /thumb. deferred: `Cache-Control`; pruning the cache (0002).
numbers (2026-11-09, 16 cores): `just real` index 2.05 s, refresh 1 ms, door* 2.9 ms; 100 `texture` thumbs in
kenney 3.7.0, cold, 6 at once: through the pool 115 ms (65 ms with no decode cap), cli opener 800–830 ms (700–770).
six 8192² 16-bit pngs, 6 at once: VmHWM 3.18 GB → 26 MB (refused by header); six 8000² 8-bit (within budget):
1.54 GB → 1.19 GB (2 decodes; the rest is gc slack). `just check` 25 s.

### m12 — the asset page
- [x] images scaled by whole numbers, pixelated, on a checkerboard; svg only in
  `<img>`
- [x] audio plays and seeks; fonts as sample text through `FontFace`
- [x] the facts and "add to export"; e2e for each kind
- [x] the asset's tags shown and edited (`PUT /api/tags`), the same file as
  `burk tag` (`decisions/0011`)

new: `view/ui/src/detail.ts`, `tray.ts` (the selection only), `view/http/tags.go`; tests: the tester's `e2e/asset*.ts`, `view/http/{tags,csp}_test.go`, `cmd/serve_tags_test.go`; review's `view/http/pack_tags_test.go`, `view/ui/src/{grid_catchup,detail_tags}.test.ts`
touch: `domain/` (model `PackTag`, service tag.go), `view/http/` (api, routes, server), `view/ui/` (api, main, grid, style)

built (tests 60ddb00): `PUT /api/tags` decodes a `TagEdit` (64 KB cap), refreshes, takes an asset's id only (a pack key
a 404), calls `Index.Tag` as `burk tag` does, answers `answerAsset` (shared with `/api/assets/{id}`). `Tag`'s word
errors match `service.ErrBadTag` (messages, goldens unchanged) → 400. page csp gains `frame-src 'none'`. detail.ts:
`imageScale` (floor of the fit ≥ 1, else the fit), sizes through the cssom on load and a `ResizeObserver`; the img's
own background is the checkerboard; a font is `FontFace("burk-<id>", url(/raw/<id>))`, sample, a–z, A–Z, 0–9 at
16/32/64 px; tags as chips and an input. tray.ts: `sessionStorage["burk.selection"]`, `header .selection-count`.
main.ts keeps the grid while an asset is shown; back to the same `location.search` restores it and its scrollTop.
review round 1: an asset's json gains `pack_tags` (`[{tag, pack}]`, the closest pack holding each); `tags` stays every
tag (the tester's tests assert it), and a pack's chip has no ×, its title naming the pack. the grid asks `pageSize`:
a page (200), or whole pages enough to reach the view, up to 2,000; `.grid-loading` says "loading n of total" while
the view is past the loaded hits; another search or a view back among them stops it (keyset cursor kept).
decided: no licence on the asset page, a link to `/p/<key>` (m13). the `x` key is m14's. `.grid-rows` is as tall as
the whole result, not the loaded rows: the back test scrolls to 20,000 px at once.
numbers (2026-11-09): `just e2e` 11.3 s (22 tests), under 0009's 20 s; `just check` 28 s. `just real`: index 2.08 s,
refresh 1 ms, door* 3.1 ms. serve, real collection, temp home: `/api/assets/{id}` 0.9 ms, `PUT /api/tags` 30 ms.
a jump to the end in chromium: tile* (24,791) 661 ms, 13 calls; png (74,239) 3.9 s, 38 calls (was ~150 calls, 6.6 s for 30k).
deferred: a word both the asset's and its pack's shows as the pack's, so the page cannot remove the asset's own.
back from a reloaded asset page runs the search again. FontFaces are not removed when leaving the page.

### m13 — the pack page
- [x] the pack's grid and its licence; confirming a candidate or none
  (`PUT /api/packs/{key}/licence`) writes the same file as `burk licence`
- [x] the pack's tags shown and edited; a tag chip in the search bar filters
  like `--tag`

new: `view/ui/src/pack.ts`, `view/http/pack.go`; tests: the tester's, `view/http/{search_cap,raw_licence}_test.go`, `pack_candidates.test.ts`. touch: `domain/service/` (search, licence), `adapter/store/search.go`, `view/`

built (tests 50a18e5): `GET /api/packs/{key}`, `PUT …/licence`, `PUT …/tags` (pack.go): the key one escaped segment,
a key only (`Index.PackInfo`; a name or an asset's id 404), refresh first, through `Confirm` and `Tag` as the cli;
answered with PackInfo, `text.PackInfoJSON`'s fields plus `ids` (`model.NewAsset(key, file).ID` of the licence file
and each candidate). a licence body is decoded strictly (unknown field 400); `Confirm`'s file error matches
`service.ErrNoFile` → 400, message unchanged. the search: `NewQuery` no longer refuses no word; `Search` refuses no
word, no tag and no pack (`service.ErrNoWord`, http 400): `NewQuery` cannot see the pack, and its tests' 4-argument
calls stay. the store reads `assets` alone when there is no fts expression, rank 0, so by path (`searchWhere`).
`/api/search` takes `tag=`. ui: api.ts `packInfo`/`putLicence`/`putPackTags`; bar.ts `tag` in the url, `renderTagChip`,
`searchable` (words, a pack or a tag); pack.ts the url, `packFactsOf`, `nestedPacks` (`/api/packs` by `<key>!/`, any
depth), the page: an aside beside the shared grid; raw links open in a tab, never framed. main.ts routes `/p/<key>`,
`follow(path)` for in-app links; the grid is kept by pathname + search, so back from an asset restores a pack's
grid as a search's. csp unchanged. review round 1:
`/raw` serves `.pdf` as `application/pdf` and a file with no extension (LICENSE) as text, sandboxed; html stays
octet-stream. the aside: facts, licence status, label, "no licence file", tags, 10 candidates + "show all n", nested.
decided: `/api/search` clamps `limit` to 2,000 (MAX_PAGE), never an error; the cli has no cap (orchestrator). a
pack's tag links `/?q=&tag=<word>`. the bar on a pack page is empty. a confirmed licence shows no way to change it
(`burk licence` does). technical-design.md updated: routes, the key in the url, `&tag=`, a pack or tag alone.
numbers (2026-11-09): `just e2e` 14.0 s (35 tests), under 0009's 20 s; `just check` 33 s. `just real`: index 2.02 s,
refresh 1 ms, door* 3.0 ms. serve, real collection, temp config and cache: `GET /api/packs/<kenney>` 70 ms (257
candidates); `?pack=<kenney>` alone 105,484 hits, 200 in 93 ms, `limit=5000` → 2,000 in 96 ms; `PUT …/licence` none
1.8 ms, kenney `Readme.html` 139 ms, both in the temp `licences.json`; a file not in the pack 400. deferred: an
html licence is downloaded, not shown (octet-stream); the asset page's tags link no search.

### m14 — the export tray
- [x] the selection survives a reload (`sessionStorage`); the game picker; target
  paths editable; the plan shown before export (`POST /api/export`)
- [x] e2e: select three assets, export into a temp game, the manifest says so

new: `view/ui/src/tray.ts`
touch: `view/http/`, `view/ui/`, `e2e/`

built (tests ae2d2c6): `GET /api/games`, `POST /api/export` (view/http/export.go) through `Index.Export`, so one flock,
manifest, CheckFile and symlink guard with the cli. `ExportRequest.Folders` by id, checked as `--to` (the error names
id and folder); `PlanFolders`, `Plan` its nil case. `Index.Games`, `ErrNoGames`, `gamedir.Games.List` (symlinked folders
count). serve wires `WithGames` only when config.json names a games folder. the api's statuses come from error kinds
under `errors.Is` (`ErrNoGame`, `ErrNoAsset`, `ErrRefused`, `ErrConflicted`), messages unchanged; gamedir's no-game
error wraps `fs.ErrNotExist`. ui: api.ts `games`/`exportPlan`; tray.ts the state functions and `renderTrayPage`; grid
`selectedAsset`; main.ts `/export`, `x` (grid, asset page, pack grid), the header's count a link to the tray.
decided: the picker's folder comes from an optional `port.GamesFolder` (adding a method to `port.Games` would break
the tester's fake). the tray plans by dry run on every change; a dry run with a conflict is a 200 with the plan. the
selection stays after an export. burk.json stays sorted by file (the tester's first assertions wanted selection order).
review round 1: a refusal from gamedir's `Write` (a folder symlinked out, a resolved reserved name) is under
`port.ErrRefused`, hence a 400; `model.CheckFile` and the game name refuse a nul; a failed copy that wrote nothing
leaves the manifest as it was (no empty burk.json). every json write route refuses bytes after its document
(`decodeOne`, view/http/body.go). tests: `view/http/export_refusal_test.go`.
numbers (2026-11-09): `just e2e` 16.3 s (50 tests), under 0009's 20 s; `just check` 36 s. `just real`: index 1.96 s,
refresh 1 ms, door* 3.1 ms. serve, real collection, temp config/cache/games: `/api/games` 0.4 ms; dry run of two
assets 1.1 ms, export 2.0 ms (a png from a nested zip, a wav to `sfx`); `burk export trial` then: both already there.
deferred: no select-all or clear-all in the tray; an asset gone from the index shows its id only.

## phase c, the ui rebuild and the flow

### m15.1 — the ui in figma
- [x] the design language, components and every screen, light and dark

built: the figma file `MGkQCc0VBcrv59htvRy0XD` (pages cover, foundations,
components, screens), agreed by the owner 2026-11-10 after three rounds (reskins
rejected; four themed drafts; a merged draft; then fewer parts, square pixels,
contrast, every kind, a calmer dark, a plain licence flow). decided:
`decisions/0013` (the look), `0014` (agents run the rebuild). `design/ui.md`
rewritten: every screen and state, pointing at its frame.
deferred to the build: an error line, "choose a game" (ui.md says how).

the rebuild, m15.2–m15.7. each screen milestone starts from its frames on page
`4 · screens` (read them with the figma mcp), keeps every e2e behaviour check
passing (changed only by a tester), and adds a playwright screenshot per frame
under `e2e/shots/` for the next review to compare with figma. no framework, no
packages, no innerHTML, the csp unchanged.

### m15.2 — the foundations in css
- [x] `style.css` defines exactly the 11 tokens of `decisions/0013` in both modes
  (light by `prefers-color-scheme: light`); no colour literal outside them
- [x] pixelify sans and karla as woff2 in `view/ui/static/fonts/` with their OFL
  texts, served embedded as `font/woff2`, `@font-face` in `style.css`; the six
  text styles as classes or custom properties
- [x] the frame as css: `.frame` (2 px edge, notched corners), `.pressable` (one
  more pixel at the bottom, pressed while active), `.selected` (accent edge and
  ring), `.tab-on` (no bottom edge); e2e measures the edge pixels at 1× and 2×
- [x] spacing 8 / 16 / 24 as custom properties

built: the 11 tokens replace the old seven and `--line` (now `--edge`; the
checkerboard is `--tile` / `--check`); the screens keep their m14 layout and
fonts until m15.4+. the fonts are google fonts' variable latin woff2s (pixelify
sans 400–700, 12 kb; karla 200–800, 32 kb, fetched 2026-11-10) with the OFL
texts from github google/fonts; `GET /fonts/{name}` serves only `.woff2`, else 404.
the frame is a 2 px border plus a `clip-path` polygon at whole css pixels (no
`border-image`: a data-url image would need `img-src data:` and a colour
literal); `--notch` is the cut's height at the bottom. selected's ring is an
inset `box-shadow`, so selecting does not move the content. the frame classes
are scoped under `.frame` (`.frame.selected`), as `.tile.selected` exists.
decided (the tester's open choices, kept): pressed means the bottom edge drops
to 2 px (and the box moves down 2 px, `translateY`); the text styles are font
shorthands `--display --title --ui --ui-small --body --small`, the spaces
`--space-s/m/l`.
deferred: a focus ring that the clip-path does not cut (an outline outside a
frame is clipped), to the first screen that frames a focusable thing (m15.4).
numbers: `just check` 58 s, e2e 56 tests in 36 s; `just real` index 2.0 s.

### m15.3 — counts for the bar and the tabs (backend first)
- [x] `burk packs` and `GET /api/packs` give each pack's asset count; the bar's
  coins and jars come from it
- [x] `/api/search` and `burk search --json` give the count per kind for the
  query, ignoring its kind filter, so every tab shows its number
- [x] goldens changed by the tester only; `just real` budgets still met
touch: `domain/service/`, `adapter/store/`, `view/text/`, `view/http/api.go`,
`view/ui/src/api.ts`, `cmd/`

built: `Pack.Assets` reads the `packs.assets` column a write already stored
(`len` of the assets written), so no schema change and no scan. a search's
`Page.Counts` is one `GROUP BY a.kind` over the same match with the kind
dropped; the total is summed from it (the kind's count, or all), replacing the
old count query, so a search is still a count plus a page. the store leaves a
kind none matched absent; `view/text` and `view/http` each fill every kind of
`model.Kinds()`, 0 included. `burk packs` prints the count as a fifth column.
decided: the old count's fts-only shortcut (no filter, no join) is gone: the
grouped count needs `a.kind`; measured, door* got no slower.
deferred: the bar's counters and the tabs on screen, to m15.4 (`main.ts` only
passes `counts: {}` for no search).
numbers (2026-11-10): `just check` 41 s; `just real` index 2.0 s, footstep*
0.7 ms, door* 3.6 ms (3.9 before), tree 3.1 ms.

### m15.4 — the search screen
- [x] the bar (logo, find, pack select, three counters) on every screen
- [x] kind tabs replace the chips; the tag filter is a removable mark
- [x] slots per `decisions/0013` (image, audio, font, file; selected; in bag)
- [x] the side: the selected asset, the bag (its slots, export to a game), keys
- [x] the start and nothing-found states; light and dark match their frames

built: `header.ts` (the bar), `search.ts` (tabs, panel, start, nothing found),
`side.ts` (chosen, bag, keys), `components.ts` (keycap, key row, icon, sprite,
panel); `bar.ts` keeps the url and gains the words, tabs and tag mark; slots in
`tile.ts` (`markTile`: selected and in bag); the grid's arithmetic moved to
`grid_layout.ts`, `TILES` 128 × 152 gap 16. figma's sprites are
`static/sprites/*.svg` behind `GET /sprites/{name}` (go test of its own). the
asset, pack and export screens keep their m14 look inside the new bar and page
padding; the old chips, tag chip, `countText` and `selectionText` are gone.
the frame's focus ring is drawn inside it (`outline-offset: -6px`). review round
1: an audio's panel plays / stops on space (figma's one-kind frame), each pack
read once per search, `style.css` split into `static/css/<screen>.css` (`GET
/css/{name}`), the tabs control the panel (`role=tabpanel`), the bag slot shows
each kind, find has no placeholder.
decided: `decisions/0015` (the tester's choices; sprites and css as files, the
audio panel, the pack cache, tabs without arrows, whole scales, the slot's gap,
the focus ring, the licence fact).
deferred: the asset, pack and export screens' own layouts (m15.5–m15.7).
numbers (2026-11-10): `just real` index 1.96 s, footstep* 0.7 ms, door* 3.6 ms,
tree 3.0 ms; `burk serve` on the real collection: `coin` 155 found, no page
error.

### m15.5 — the asset page
- [x] the viewer per kind: image, audio (play, progress, time), font, none (model,
  other, not indexed: no put in bag)
- [x] the side: pack facts, put in bag, open pack, tags, keys; the error line

built: `viewer.ts` (the viewer per kind: image on the checkerboard with its
scale in the heading, figma's player over an `<audio>` without controls, the
font's sample field and three lines, no preview with the extension);
`detail.ts` the page (heading, error line, side with the pack panel, tags as
marks with the `add` field, keys) and `assetFacts`, `sizeText`, `scaleText`;
it answers `x` and space itself, `main.ts` keeps escape and pauses the sound
when the page is left. `static/css/asset.css`; the asset's old rules left
`screens.css`, whose tag and input rules are now scoped to `.pack`; the
checkerboard moved to `.viewer.image`; `factsOf` is gone. review round 1:
`scale.ts` (no circular import), the page's `leave` (sound, font face,
observer) and `e2e/asset_leave.test.ts` for it and for space in a field,
`focusedKey` in `dom.ts`.
decided: `decisions/0016` (the tester's choices; the page waits for its pack,
the audio paused on leaving, a pack's tag without remove).
test fixed by the tester: `asset_drive.ts:282` waited for the `<audio>` to be
visible, which chromium never makes one without controls (`09964e4`).
deferred: the pack and export screens' layouts (m15.6–m15.7); a pack's tag
drawn with figma's × (it cannot be removed here).
numbers (2026-11-10): `just check` green, e2e 101 tests; `just real` index
2.07 s, footstep* 0.7 ms, door* 3.6 ms, tree 3.1 ms; `burk serve` on the real
collection: an image, an audio and a font page, no page error.

### m15.6 — the pack page
- [x] tabs with the pack's counts, the heading, the grid, about with tags
- [x] the licence as one form: the candidates and "no licence file" as radios,
  show all past three, the label, one confirm (the same `PUT …/licence`); the
  confirmed state

built: `pack.ts` (tabs over `renderTabs`, the heading with jar and `n assets`,
the panel holding the grid and the error line, about with facts, tag marks,
the `add` field and the nested links, keys) and `pack_licence.ts` (the form:
radios, show all redraws the list, label, one confirm; or the facts);
`static/css/pack.css` (figma's radio box in css), the pack rules gone from
`screens.css`. `main.ts`: `?kind=` read by `kindOfPackSearch`, the first page
asked once for the tabs and the grid, another tab keeps the page until ready,
escape on `/p/` goes back; `follow` pushes a state so back knows the page was
reached in the app. review round 1: a tab switch keeps the side (`PackPage`,
`showSearch`), the candidate's name checks its radio and an `open` glyph
(`sprites/open.svg`) links the file, confirm disabled while sent, `loadTray`
and `viewOfGrid` out of `main.ts` (297 lines); `e2e/pack_form.test.ts` (a
refused PUT on the error line, one PUT, the side kept, esc back a tab).
decided: `decisions/0017` (the tester's choices; the state, tabs in history,
one search, the side kept, the open glyph, the nested box, the radio).
deferred: the export screen (m15.7). figma mismatches left: the side is taller
than the 900 px frame (the `add` field and the `space` key, which figma lacks),
so `esc` scrolls into view; the nested links have no place in figma.
numbers (2026-11-10): `just check` green (63 s), e2e 122 (one run saw
`foundations.test.ts`'s 1× edge check fail, green alone and on the rerun); `just real` index
1.96 s, footstep* 0.7 ms, door* 3.6 ms, tree 3.1 ms; `burk serve` on the real
collection: kenney's page, 105,484 assets, inside 62 packs, 7 not indexed,
no page error, no licence confirmed.

### m15.7 — the export screen
- [x] the game select and its folder, a row per asset (folder field, target,
  plan mark, remove), the plan panel and export
- [x] the states: a conflict (export disabled, its one line), ready, done, the
  empty bag, choose a game
- [ ] the pilot resumes: the owner uses burk for a real game (m15)

built: `tray_page.ts` (the main panel: heading and `n files`, the game field
and its folder, the rows or the bag is empty; the side: plan with its counts,
one line and export, keys), `tray_row.ts` (slot from the bag's `bagFace`,
name and pack name, folder field, target and `.owner`, the plan mark,
remove), `tray_plan.ts` (the words, the request); `tray.ts` keeps the
selection and re-exports the words. `static/css/export.css`; `screens.css`
gone, its line in `view/http/css_test.go` now `export.css`. `main.ts`: escape
on `/export` goes back, and back with no state follows `/` (was `/?q=`);
`loadTray` gets `/api/packs` for the names. review round 1: a change while
an export is out is planned once it answers (`e2e/export_busy.test.ts`).
decided: `decisions/0018` (the tester's choices; the split, the 112 px mark
upper case by css, the flat disabled export, the lines' colours).
deferred: nothing of the screen. figma mismatches left: the field's `▾` is
larger than figma's (as the bar's pack field); the slot shows the real
thumbnail at a whole scale, not figma's mini sprites.
numbers (2026-11-10): `just check` green (67 s), e2e 134; `just real` index
2.52 s, footstep* 0.7 ms, door* 3.6 ms, tree 3.1 ms; `burk serve` on the real
collection: `/export` with three sounds, choose a game, 6 games listed, no
request but GETs, no page error. no export pressed.

### the flow, m15.8–m15.14

second pilot finding (2026-11-10, the owner): the screens look right but the
flow is slow. the owner named four (double click, tab scroll, all assets,
pressable keys); the rest the orchestrator found reading the code. each is
its own milestone, backend first where it needs one. delegated as the
rebuild was (`decisions/0014`, extended).

### m15.8 — every asset (backend first)
- [x] `burk search` with no terms (and no filter) lists every asset, paged;
  `/api/search` with an empty query answers the same, with `counts`
- [x] the start screen is the grid of every asset under the kind tabs; the
  pack select alone shows that pack's assets
- [x] `just real` gains a no-terms search, inside the 5 ms budget

built: tests `d81559e`. `adapter/store/every.go`: no word and no tag reads
`assets` by pack key, then path, through `assets_by_pack (pack, path)` or the
new `assets_by_kind (kind, pack, path)`, keyset `(pack, path)` (the cursor
gains the pack); counts are sums of the new `pack_kinds`, written and cleared
with a pack's assets (`KindCounts` reads it too). schema version 8. a word
search puts `+` on kind and pack so the match leads. `ErrNoWord` gone; cobra
`search [terms]`. ui: `headingText`; `searchable`, `startText`, `showStart` and
the `.start` css gone; `/` shows tabs and the grid; every asset with none says
"no assets". `just real` searches ` =118037`.
decided: `decisions/0019` (the tester's order, no-word rule and heading; the
indexes, the counts table, the `+`). 0015's start lines point to it.
deferred: nothing.
numbers (2026-11-10, real index, 118,084 assets): no terms 0.16 ms, `--type
audio` 0.17 ms (54 ms before), kenney pack alone 0.28 ms (110 ms), deep page
0.18 ms; footstep* 0.7 ms, door* 3.7 ms, tree 3.1 ms; full index 2.21 s (1.95
s before), refresh 1 ms. `just check` green, e2e 137.

### m15.9 — the mouse does what the keys do
- [x] a double click opens a slot (search, pack grid, the bag's slots)
- [x] every keycap in a keys legend is a button that does its key
- [x] a slot is a link to `/a/<id>`: ctrl, cmd or middle click opens a new tab
- [x] a bag slot selects its asset; the side bag can take one out

built: tests `549232f`. `tile.ts`: a slot is `a.tile`, `tabindex=-1`;
`grid.ts` selects on a plain click, opens on a plain dblclick (`modified`
guards both), `selectID` picks a bag's asset and scrolls to it.
`components.ts`: `keyRow`'s keycap is a button that never takes focus and
calls `pressKey` (blur, then a keydown on the document); `keyHint` keeps
the empty export's `x` a plain row. `side.ts`: a fixed `chosen-place` keeps
the bag still; a bag slot picks (`pick`, else the chosen panel), opens on
dblclick, holds a 24 px `button.take-out` (keyboard focus moves on);
`side.shown` lets the keys act on it. `dom.ts` `focusedKey` leaves a tile's
enter and space to the page. own tests: `e2e/bag_side*`,
`grid_modified`, `keycap_button`, `side_bag`.
decided: `decisions/0020`; 0015's chosen panel line points to it.
deferred: shift-click (m15.14); a pick by bag of an asset past the grid's
loaded pages shows it in the chosen panel instead.
numbers (2026-11-10): `just check` green, e2e 164; `just real` full index
2.21 s, no terms 0.17 ms, door* 3.6 ms.

### m15.10 — the grid keeps its place
- [x] each tab keeps its scroll and selection while the query is the same
- [x] switching tabs keeps the selected asset selected and in view when the
  new tab holds it
- [x] the same on the pack page; back from an asset returns focus to its slot

built: tests `424a54d`. `grid_spot.ts`: `sameQuery`, `tabHolds` and
`createSpots`, the keeper: `leave` notes the spot as a route starts (the grid
in the page), `place` after `grid.show` carries the selection or restores the
kept spot (a new query forgets them all), `back` restores the scroll and
focuses the selected slot; a switch mid-place, nothing picked, keeps the
carry and the spot; an asset page ends the place.
`grid.ts` `seek` fetches 2,000-hit pages until one holds an id, saying
`loading`, stopped by a selection; a slot's clicks moved to `grid_mouse.ts`.
`main.ts`: `gridScroll` gone. own tests: `grid_seek`, `e2e/spot_seek*`.
decided: `decisions/0021` (the tester's: the carry beats the kept spot, the
least scroll, spots of the current query only, the name; the builder's: a
sequential walk, no backend feature; a kept selection is not scrolled to).
deferred: an asset's position in a search (or an offset) for parallel pages,
until a deep carry is felt slow.
numbers (2026-11-10): `just check` green, e2e 180; `just real` full
index 2.21 s, no terms 0.17 ms, door* 3.6 ms; `burk serve` on the real
collection: the last sound carried audio → all (index 116,792) 630 ms, 60
pages; the last model 649 ms; all → image 37 ms; no request but GETs, no
page error.

### m15.11 — moving without going back
- [x] on an asset page, ← and → open the previous and next asset of the grid
  it came from (the url replaced, not pushed)
- [x] `x` puts in the bag or takes out, everywhere; the button says which

built: tests `aa6f326`. `asset_step.ts`: `createStepper` (steps while the
history entry's `grid` is the grid's page and the grid holds the asset, read
from the url), `stepBy`, `gridOfState`, `assetOfPath`, `STEP_KEYS`.
`grid_reach.ts` holds `seek` and the new `hitAt` (pages of 200);
`grid_spot.ts` `back` scrolls to and notes a selection moved since. a step
keeps the old page until the next is read (asset and pack in parallel,
`readAsset`, `side.packOf`). `tray.ts` `toggleSelection`, `bagVerb`;
`bag.ts` shows the bag (asset page `showBag`, pack page `showVerb`; the
side's legend and chosen panel follow). `setKeyDoes`, KEY_OF's ← →.
`grid_player.ts`, `bag.ts` out of `main.ts`. own tests: `asset_step.test.ts`,
`e2e/asset_step_keep*` (no blank while → is held).
decided: `decisions/0022` (the tester's: one index, ↑ ↓ nothing, ends do
nothing, only from a grid, the legend, the next page, the toggle's words;
the builder's: the grid in the history state, a step selects in the grid,
the url as the page's id).
deferred: nothing.
numbers (2026-11-10): `just check` green, e2e 199, bun 313; `just real`
full index 2.21 s, no terms 0.16 ms, door* 3.6 ms.

### m15.12 — search as you type
- [x] the grid follows find while typing (debounced, history replaced); enter
  is no longer needed; the pack select applies at once

built: tests `8a0a690` (first `7e5c9ac`: the type scenario copied `asked`
after back, which asks its own search; the tester moved it). `find_typing.ts`:
`PAUSE` 150 ms, `typedQuery` (what each screen searches), `createFindTyping`
(the burst a flag in memory, ended by `route`; first search pushes, later
replace; enter at once, replacing the burst and ending it; typed words that
leave the url as it is show nothing). `header.ts` find's `oninput`.
`main.ts`: the pack select, the tabs and the mark read find's words;
`showSearch` sets find's value only when it differs (the caret stays).
own tests: `find_typing.test.ts`.
decided: `decisions/0023` (the tester's; the builder's: a pack page's typing
searches that pack with its tab, elsewhere everything; the flag; the words
read from find; a burst's passing query leaves no spot or seek).
deferred: nothing.
numbers (2026-11-10): `just check` green, e2e 216, bun 319; `just real`
full index 2.20 s, no terms 0.16 ms, door* 3.6 ms; `burk serve` on the real
collection, keys 40 ms apart: the grid of `footstep`, `door`, `tree` (image
tab) and an emptied find showed 120–166 ms after the last key, one search
per burst, no request but GETs, no page error.

### m15.13 — small finishes
- [x] each screen sets the page title (the query, the asset, the pack)
- [x] the asset page copies its id and its `burk export` line for an agent
- [x] after an export is done, "empty the bag"

built: tests `99352dd`. `title.ts`: `titled`, `searchTitle` (words, else
`tag <tag>`, else every asset), `routeTitle`, set by `route` before loading
(an asset the grid holds selected, a pack `/api/packs` lists; else `burk`),
then by `showAsset` and `showPack` once read. `asset_copy.ts`: `exportLine`
(`<game>`; `--to` the `burk.folders` folder, else `<folder>` for other;
`shellWord` quotes), `createCopies` (copied 1.5 s; a refusal or no
clipboard on the error line; `leave`); `detail.ts` `copyButtons`, a row
after the actions, read from the `store` main.ts passes (sessionStorage).
`tray.ts` `emptySelection`; `tray_page.ts` `button.empty-bag` appended to
the plan beside the done line only. own tests: `title.test.ts`,
`asset_copy.test.ts`, `asset_copy_clipboard.test.ts`, `tray_empty.test.ts`,
`e2e/title_steps*` (← →, back, forward). review round 1 folded in.
decided: `decisions/0024` (the tester's titles, copies and empty the bag;
the builder's: titled at route, the folder or holes, quoting, 1.5 s).
deferred: nothing.
numbers (2026-11-10): `just check` green, e2e 221, bun 349; `just real`
full index 2.21 s, no terms 0.17 ms, door* 3.6 ms.

### m15.14 — picking many
- [x] shift-click and shift-arrows select a range of slots; the side shows
  how many are picked
- [x] `x` (and put in bag) puts every picked asset in the bag at once

built: tests `a92a8ef`. `grid_pick.ts`: `createPicking`, the selected index
and the anchor, `picked`, `extend`, `collapse`; a change marks the drawn
slots and calls `chosen`, then `picked`, only when changed. `grid.ts` keeps
the hits and draws; `key(k, extend)`, esc collapses. `grid_mouse.ts`:
shift is the grid's (`modified` keeps alt), a shift press prevents text
selection. `picked.ts`: `pickedText`, `pickedVerb`, `kindsText`,
`packsText`, `renderPicked`; `side.ts` shows it in the chosen panel's
place, the x row following; `chosen.ts` the chosen panel, out of
`side.ts`; `components.ts` `actionButton`. `tray.ts` `togglePicked`,
`bag.ts` `togglePicked` and the pack page's panel (`PackPage.showPicked`,
atop its side). `screen_keys.ts` the document's keys, out of `main.ts`;
`keptGrid` collapses a range. own tests: `grid_pick_stale.test.ts`,
`picked.test.ts`, `bag_picked.test.ts`.
decided: `decisions/0025` (the tester's anchor, toggle and collapses; the
builder's: a restart collapses, the panel's 198 px place and facts, the
pack page's above about). 0020 and 0022 point to it.
deferred: a range past the loaded pages.
numbers (2026-11-10): `just check` green, e2e 234, bun 397; `just real`
full index 2.20 s, no terms 0.16 ms, door* 3.6 ms.
