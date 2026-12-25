# status

active: `m22` (inventory ui cohesion, `issues/0006`–`0008`), next slice `m22.5` (owner review polish: smooth audio playhead cursor, smaller magnifier icon, bundled asset credits, improved logo). `m22.1` (`milestones/m22.1.md`), `m22.2` (`milestones/m22.2.md`), `m22.3` (`milestones/m22.3.md`, unified `bag` + CC0 `monogram` font), and `m22.4` (`milestones/m22.4.md`, `settings` view + theme persistence + cache actions) are closed.

## where things are

- the cli, the server and every screen are built (`docs/milestones/`).
- the owner's pilot (`m15`) has not resumed.
- `m18` (`m18.1` to `m18.4`) is signed off and closed.
- `m19` (`m19.1`, `m19.2`) is closed: 4,099 audio, 8,041 `.fbx`, and 6,916 `.glb` real assets carry extracted metadata.
- `m20` (`m20.1`, `m20.2`) is closed: lazy `viewer3d.js` bundle (`decisions/0031`), browser-rendered cached 3d thumbnails (`decisions/0032`), `just e2e` 260 pass in 36.17 s on 2026-12-24 (budget 60 s).
- `m21` (`m21.1`, `m21.2`) is closed (`milestones/m21.1.md`, `milestones/m21.2.md`): persistent `~/.config/burk/shortlists.json` + `burk shortlist` CLI + `/shortlists` and `/shortlists/<name>` audition screen in `burk serve`; `just check` green (264 e2e in 36.12 s), `just untouched f1a8f55` clean, and `just real` green on 2026-12-25.
- `just real` cold full index budget bumped to 10 s (real collection grew to 210 packs / 129,564 assets; 8.57 s cold, 2 ms refresh on 2026-12-24).
- `assets/CuiGames_Accessory_Kit_Muzzles_Charms_FX.zip` in the collection is broken and listed as unreadable.

## open issues

`0004`, `0005`, `0009`, `0010`, `0011` in `docs/issues/`. (`0001` closed in `m19`, `0002` closed in `m21`, `0003` closed in `m20`, `0006` closed in `m22.3`, `0007`–`0008` closed in `m22.2`.)
