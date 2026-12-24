# status

active: `m21` (audition shortlists, `issues/0002`; mcp deferred to backlog), building `m21.2` (audition screen in `burk serve`). `m21.1` (shortlists backend + cli) is closed.

## where things are

- the cli, the server and every screen are built (`docs/milestones/`).
- the owner's pilot (`m15`) has not resumed.
- `m18` (`m18.1` to `m18.4`) is signed off and closed.
- `m19` (`m19.1`, `m19.2`) is closed: 4,099 audio, 8,041 `.fbx`, and 6,916 `.glb` real assets carry extracted metadata.
- `m20` (`m20.1`, `m20.2`) is closed: lazy `viewer3d.js` bundle (`decisions/0031`), browser-rendered cached 3d thumbnails (`decisions/0032`), `just e2e` 260 pass in 36.17 s on 2026-12-24 (budget 60 s).
- `m21.1` is closed (`milestones/m21.1.md`): persistent `~/.config/burk/shortlists.json` (keyed by locators) + `burk shortlist create|list|show|decide|close` (plain + `--json`), `just check` green and `just untouched d9c4087` clean on 2026-12-24.
- `just real` cold full index budget bumped to 10 s (real collection grew to 210 packs / 129,564 assets; 8.57 s cold, 2 ms refresh on 2026-12-24).
- `assets/CuiGames_Accessory_Kit_Muzzles_Charms_FX.zip` in the collection is broken and listed as unreadable.

- `m21.2` review corrections applied; `just check` green (264 e2e in 35.81 s), `just real` green and frozen tests unchanged on 2026-12-25; awaiting review.

## open issues

`0002`, `0004`, `0005` in `docs/issues/`. (`0001` closed in `m19`, `0003` closed in `m20`.)
