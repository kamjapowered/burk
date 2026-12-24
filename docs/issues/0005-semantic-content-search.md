# 0005 optional offline semantic content search

filed: 2026-12-24
status: open

## problem

even with embedded file metadata (`0001`) and pack tags, many indie bundle assets have generic filenames and zero embedded metadata (`SFX_14.wav`, `strafe (2).fbx`, `prop_09.glb`). fts5 cannot find them by how they actually sound or look.

## proposal

- add an optional, offline semantic indexing pass (kept outside core v1 so `burk` stays a single zero-dependency go binary by default):
  - **audio:** local clap embeddings over audio clips to support text-to-audio queries (e.g. `"heavy metallic coin clink"`).
  - **images / 3d thumbnails:** local clip/siglip embeddings over cached thumbnails to support visual text queries (e.g. `"rusted oil barrel"`).
- store vectors in a disposable sidecar cache beside `index.db` and blend or expose them via a `--semantic` flag on `burk search` and a toggle in `burk serve`.
