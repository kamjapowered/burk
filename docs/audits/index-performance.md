# index performance

dated 2026-11-09. sources: throwaway go spikes and a count of the collection in `~/piwa/kamjapowered/assets`, both run before burk was built.

## the collection

| | |
|---|---|
| zips | 39 |
| the big one | `kenney-game-assets-all-in-1-3-7-0.zip`: 541 MB, 93,371 entries, 58,144 png, 5,907 svg, 5,344 fbx, 5,271 obj |
| nested archives | all inside the kenney zip: 52 zips (88 MB in total, the largest 14 MB, all open fine) and 7 `.unitypackage` (listed, not indexed) |
| compression | 90,990 entries deflated, 2,381 stored. deflated entries are not seekable, so an entry is read whole to serve it |
| reading the kenney zip's table of contents | 0.21 s (python) |
| 3d | glb in every 3d pack: the psx packs, pizza doggy, the retro fps kit |
| audio | mostly ogg and wav, some mp3 and flac |
| not previewable | 2 unreal packs (`.uasset`), one `.blend`, fl studio projects |
| not assets | `kenney-...-3-4-0-linux.zip` is only the launcher appimage. the folder also holds tutorial videos, soundtracks and `coupon-codes.txt`, to move out |

## the spikes

throwaway go in a scratch folder, 16 cores. the os file cache was warm from earlier reads, so a cold first run reads more from disk; the margins are wide enough that it does not change a decision.

| | result |
|---|---|
| fts5 in `modernc.org/sqlite` | works (v1.62.0) |
| listing all 39 zips + 52 nested | 98 ms, 118,037 entries |
| sqlite insert + fts5 build | 439 ms, db 28.8 MB |
| searches | under 0.2 ms: `footstep*` 167 hits, `door*` 1,281, `tree` 1,855 |
| image dimensions, every png/jpg/gif | 468 ms for 60,908 images, none failed |
| duplicates by crc32 + size | 3,696 groups |
| thumbnails, kenney | p50 0.18 ms, p99 1.2 ms; 11,314/s in parallel |
| thumbnails, psx textures (avg 185 KB) | p50 3.8 ms; 1,592/s in parallel |
| thumbnails, worst case (7 MB skybox) | 134 ms |

## what followed

- no background second pass is needed. listing, the index and the image dimensions together take about a second, so a full index runs at startup.
- thumbnails on demand are enough. a screen of about 100 tiles costs well under 100 ms even for the large textures.
- small images skip thumbnails: the average kenney png is 1 KB, smaller than its own thumbnail.
- the default `unicode61` tokenizer is used: a tokenizer that kept `_` inside words found nothing for `footstep`.
