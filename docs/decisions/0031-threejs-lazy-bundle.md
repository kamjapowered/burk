# 0031 three.js as a lazy static bundle

2026-12-24

## context

`m20.1` adds `.glb` and `.fbx` 3d and animation previews to `burk serve` using three.js (`GLTFLoader`, `FBXLoader`, `OrbitControls`, `AnimationMixer`). `burk` ships as a single Go binary embedding `view/ui/static/` (`decisions/0005`, `decisions/0026`, `decisions/0028`) and works offline.

## decision

pin `three` and `@types/three` in `package.json` / `bun.lock`, and build a second committed static bundle `view/ui/static/viewer3d.js` alongside `app.js`:

- `just js` builds both `view/ui/static/app.js` and `view/ui/static/viewer3d.js`; `just js-check` verifies both are fresh.
- `app.js` stays small and fast for search, images, audio and fonts; it dynamically loads `/static/viewer3d.js` only when a `.glb`, `.fbx` or `.obj` preview or thumbnail is needed.
- the Go binary embeds both files, so `GOWORK=off go build .` still produces one standalone offline binary with no runtime Bun or network dependency.

## consequences

- two committed bundles in `view/ui/static/` instead of one, and `viewer3d.js` adds ~600 KB to the repo/binary.
- opening non-3d pages pays zero parse/download cost for three.js.
