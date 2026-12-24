# burk

a local tool to explore every asset pack i own and export assets into the game
being built. written 2026-11-09 from the conversation that decided it. nothing
here is built yet.

**the name.** swedish for jar (and can). short, free as a command, and it
lands as i move to sweden. `jar` was the first idea and was dropped because
`/usr/bin/jar` is the jdk's tool and a `.jar` is itself a zip.

## what it is for

two users, two interfaces, one index:

- **me**, a visualizer in the browser: browse, search and preview everything i
  have, then pick what a game needs
- **agents**, a cli over the same index: find assets cheaply, in a few hundred
  tokens instead of opening zips, and propose them for a game

it is local only, always. most packs are paid and their licences forbid
redistribution.

it is vibecoded. by kamja's split it is tooling, not something i want to learn.

## how it works

1. **packs can be zipped or loose.** nothing has to be extracted by hand, and a
   folder of loose files works the same as a zip. go gives both the same
   `fs.FS` interface, so one code path reads them
2. **burk scans one or more roots** and builds an index: pack, path inside the zip, type,
   size, and metadata like image dimensions or audio duration. a zip keeps its
   table of contents at the end, so listing it needs no extraction
3. **the browser asks, burk streams.** a preview is read straight out of its zip
   on request
4. **agents never open the zips.** only burk does, to index, to preview and to
   export

## what it has to do

### v1

- **several roots**, listed in `~/.config/burk/config.json` with the games
  folder export writes into. `--root <path>` overrides it for a one-off scan.
  so zipped packs and a cleaner, sorted folder can live side by side
- **what a pack is**, under each root:
  - every zip, at any depth, is a pack
  - every top-level folder is a pack (`kevin-macleod/`); zips inside it are
    still their own packs
  - loose files directly in a root form one pack named after the root
- index every zip, including zips nested inside zips, and every loose file
- search and filter by type, pack, and name
- previews in the browser:
  - images: png, jpg, gif, svg
  - audio: wav, ogg, mp3, flac, with a play button
  - fonts: ttf, otf, rendered as sample text
- show each pack's licence file on its page. names vary (`License.txt`, a pdf,
  nothing), so burk proposes candidates and i confirm by hand where needed
- a cli for agents: `burk search footstep --type audio`, `burk info <id>`,
  plain text by default
- export into a game:
  - select assets, export to `games/<name>/assets/`
  - write a manifest per game: each file, its pack, its path inside the zip,
    its licence. same idea as `game-of-life/assets/LICENSE.md`'s per-file table
  - re-exportable from the manifest, and it says when an asset is already there
    instead of copying it twice

### v2

- 3d previews from **glb**. every 3d pack i own ships a glb next to its obj and
  fbx, so fbx is never needed for previews

### later, only when a game asks for it

sprite sheet slicing, tags, duplicate detection.

### out of scope

- formats only their own app reads: unreal `.uasset`/`.umap`
  (`eastern-village`, `toon-soldiers`), `.blend`, fl studio `.flp`. listed,
  never previewed
- non-zip archives (`.rar`, `.7z`, `.unitypackage`): listed as not indexed. the
  kenney zip holds 7 `.unitypackage`

## the collection, measured 2026-11-09

what burk has to handle, from `~/piwa/kamja/assets`:

| | |
|---|---|
| zips | 39 |
| the big one | `kenney-game-assets-all-in-1-3-7-0.zip`: 541 MB, **93,371 entries**, 58,144 png, 5,907 svg, 5,344 fbx, 5,271 obj |
| nested archives | all inside the kenney zip: **52 zips** (88 MB in total, the largest 14 MB, all open fine) and **7 `.unitypackage`** (listed, not indexed) |
| compression | 90,990 entries deflated, 2,381 stored. **deflated entries are not seekable**, so an entry is read whole to serve it |
| reading the kenney zip's table of contents | 0.21 s (python) |
| 3d | glb in every 3d pack: the psx packs, pizza doggy, the retro fps kit |
| audio | mostly ogg and wav, some mp3 and flac |
| not previewable | 2 unreal packs (`.uasset`), one `.blend`, fl studio projects |
| not assets | `kenney-...-3-4-0-linux.zip` is only the launcher appimage. the folder also holds tutorial videos, soundtracks and `coupon-codes.txt`, to move out |

## the risk

scope creep, not difficulty. v1 is what is listed above, and nothing joins it
unless a game needs it.

## related

the same principle as the agentic update's `xpeto docs` idea
(`~/piwa/kamja/xpeto/docs/roadmap/the-agentic-update.md`): give an agent one
command that answers its question instead of making it dig through files. the
two may end up with the same shape.

## technology

**settled 2026-11-09.** chosen by the agent that will code it, agreed by me.

| layer | choice | why |
|---|---|---|
| program | **go**, one binary, the system go (no `gotip`) | stdlib reads zips (nested ones from memory), serves http, resizes images, embeds the frontend. i can read it, agents write it reliably. rust buys nothing at this scale |
| commands | `burk index`, `burk serve`, `burk search`, `burk info`, `burk export` | one binary, text output by default, `--json` for agents |
| index | **sqlite with fts5**, `modernc.org/sqlite` (pure go, no cgo), default `unicode61` tokenizer so `_` and `-` split words | 100k rows is small, name search in milliseconds. agents can query it with `sqlite3` when no command fits |
| indexing | two passes: list every entry (seconds, browsable right away), then metadata in the background (image size from the header, audio duration). only changed zips and loose files are re-indexed (size + mtime) | the browser is usable before metadata is done |
| duplicates | zip crc32 + size, from each zip's own table of contents. loose files have none, so burk computes their crc32 on first read and again only when their mtime changes | free for zips, one read for loose files |
| serving | all zips stay open; a requested entry is decompressed whole into a small lru cache and served with `http.ServeContent` | deflated entries cannot be read from the middle; `ServeContent` still gives range requests, so audio seeks |
| thumbnails | **small images are served as they are**; larger ones get a thumbnail on first request, cached on disk keyed by crc32 + size, nearest-neighbour scaling | the average kenney png is 1 KB, smaller than its own thumbnail. the grid loads small files either way, pixel art stays sharp |
| frontend | **typescript, no framework, bundled by `bun build`** into one js file embedded in the binary. no packages, no `node_modules` | a compiler catches the agent's mistakes before the browser does. bun is already installed and needs no config |
| grid | hand-written virtualization: fixed-size tiles, only visible rows exist, results fetched from the server in pages | fixed tiles make it arithmetic, not a library |
| 3d (v2) | three.js as one vendored es module, glb only, on the detail page. grid thumbnails rendered once by the browser and posted back to the cache | no gpu needed on the go side |
| data | index and thumbnail cache in `~/.cache/burk`. deleting it resets burk | nothing global, nothing running in the background |
| install | `go install`, one binary in `~/go/bin` | the build needs go and bun; running burk needs only the binary |

**spikes, run 2026-11-09.** throwaway go in the scratchpad, 16 cores. the os
file cache was warm from earlier reads, so a cold first run reads more from disk;
the margins below are wide enough that it does not change a decision.

| | result |
|---|---|
| fts5 in `modernc.org/sqlite` | **works** (v1.62.0) |
| listing all 39 zips + 52 nested | **98 ms**, 118,037 entries |
| sqlite insert + fts5 build | **439 ms**, db 28.8 MB |
| searches | **under 0.2 ms**: `footstep*` 167 hits, `door*` 1,281, `tree` 1,855 |
| image dimensions, every png/jpg/gif | **468 ms** for 60,908 images, none failed |
| duplicates by crc32 + size | 3,696 groups |
| thumbnails, kenney | p50 0.18 ms, p99 1.2 ms; **11,314/s** in parallel |
| thumbnails, psx textures (avg 185 KB) | p50 3.8 ms; 1,592/s in parallel |
| thumbnails, worst case (7 MB skybox) | 134 ms |

**what changed because of them:**

- **no background second pass is needed.** listing, the index and the image
  dimensions together take about a second, so a full index can simply run at
  startup. the two-pass design stays only for audio duration, if that turns out
  slow
- **thumbnails on demand are enough.** a screen of ~100 tiles costs well under
  100 ms even for the large textures. nothing is generated ahead of time
- **small images skip thumbnails**, see the table above
- the first search test returned 0 hits for `footstep` because the spike's
  tokenizer kept `_` inside words. the default tokenizer fixes it
