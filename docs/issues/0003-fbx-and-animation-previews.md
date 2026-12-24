# 0003 fbx and animation previews in burk serve

filed: 2026-12-24
status: closed (m20.1, m20.2)

## problem

`m16` and `m17` in `docs/roadmap.md` only cover `.glb` previews and thumbnails. mixamo animations and most bought 3d character/weapon/animation packs ship as `.fbx`, so 3d fps workflows still see extension tiles instead of actual meshes and motion.

## proposal

- extend `m16` (3d asset page preview) to load both `.glb` and `.fbx` (via three.js `GLTFLoader` + `FBXLoader`).
- when a `.glb` or `.fbx` contains animation clips, provide playback controls (`AnimationMixer`: play/pause on space, clip selector if multiple, and timeline scrubber).
- extend `m17` thumbnail generation so `.fbx` meshes and animation clips also get cached thumbnails.
