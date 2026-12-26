# 0019 binary fbx clips fail in three.js fbxloader with unknown property type

status: done in m28.2
filed: 2026-12-26

some valid binary `.fbx` files (observed on 3 of 7 real mixamo animation clips: `jump.fbx`, `left strafe walking.fbx`, `right turn 90.fbx`) fail to open in `viewer3d.js` with `Unknown property type`. three's `FBXLoader` `endOfContent` assumes a shorter binary footer than those files have and reads past the end of the node tree. this can affect any binary `.fbx`, with or without a mesh, and needs a workaround in `model_load.ts` (`loadFBX`).
