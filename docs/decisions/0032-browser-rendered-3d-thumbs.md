# 0032 browser-rendered 3d thumbnails cached on disk

2026-12-24

## context

`m20.2` adds cached PNG thumbnails (`~/.cache/burk/thumbs/<crc32>-<size>.png`) for `.glb`, `.fbx` and `.obj` assets. `burk` is a standalone Go binary with no external 3d renderer, and the cold full index is already 7.49 s of its 8 s budget (`m19.2`), so 3d rendering cannot run synchronously during `burk index`.

## decision

render 3d thumbnails on demand in the browser using `viewer3d.js` (`decisions/0031`) and cache the resulting PNG on disk through `burk serve`:

- when `GET /thumb/{id}` has a cached PNG for a `.glb`/`.fbx`/`.obj` asset, `burk serve` serves it directly from `~/.cache/burk/thumbs/<crc32>-<size>.png` (same cache as images).
- when uncached, the browser queues visible `.glb`/`.fbx`/`.obj` cards (bounded concurrency, e.g. 2 at a time), renders a framed 3/4 view (first frame if animated) on an offscreen WebGL canvas, and uploads the PNG via `PUT /api/thumbs/{id}`.
- `burk serve` validates the upload (localhost-only, PNG header, bounded byte size, asset is `.glb`/`.fbx`/`.obj` with known crc32) and atomically writes it to the thumb cache.

## consequences

- zero external runtime dependencies (no Blender, Assimp, or headless Chromium needed to run `burk serve`) and 0 ms added to `burk index`.
- the first time a 3d asset appears in the grid (or is opened), its thumbnail renders in the browser and is cached on disk for every visit after.
- an offline batch pre-warmer (`burk thumbs`) can be added later if a game ever asks for one.
