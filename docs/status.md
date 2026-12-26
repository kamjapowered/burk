# status

active: none — `m26` (`m26.1`) is closed (`milestones/m26.1.md`). next: `m27.1` (hide dotfiles and dot-directories in config, index/search, and `burk serve`, `issues/0013`).

## where things are

- the cli, the server and every screen are built (`docs/milestones/`).
- the owner's pilot (`m15`) has not resumed.
- `m18` (`m18.1` to `m18.4`) is signed off and closed.
- `m19` (`m19.1`, `m19.2`) is closed: 4,099 audio, 8,041 `.fbx`, and 6,916 `.glb` real assets carry extracted metadata.
- `m20` (`m20.1`, `m20.2`) is closed: lazy `viewer3d.js` bundle (`decisions/0031`), browser-rendered cached 3d thumbnails (`decisions/0032`), `just e2e` 260 pass in 36.17 s on 2026-12-24 (budget 60 s).
- `m21` (`m21.1`, `m21.2`) is closed (`milestones/m21.1.md`, `milestones/m21.2.md`): persistent `~/.config/burk/shortlists.json` + `burk shortlist` CLI + `/shortlists` and `/shortlists/<name>` audition screen in `burk serve`; `just check` green (264 e2e in 36.12 s), `just untouched f1a8f55` clean, and `just real` green on 2026-12-25.
- `m23.1` is closed (`milestones/m23.1.md`, `decisions/0034`): unified derived + owner tags in SQLite (`asset_tags`, `pack_tags`, `assets_fts.tags`), repeatable `--tag` / `?tag=`, kind-tag sugar, `tag_counts`, and `derived_tags`; `just untouched 357b525` clean, `just check` green (107 e2e in 20.62 s), and `just real` green (211 packs, 132,535 assets: 9.21 s cold, 2 ms refresh) on 2026-12-26.
- `m23.2` is closed (`milestones/m23.2.md`, `issues/0009`): repeatable `tag=` URL/tokens, tag-backed `assets` tabs with distinct `all` count, browsable `tag_counts` filter strip, and read-only `derived_tags` in sidebar; `just check` green (325 TS tests, 110 e2e in 21.99 s) and `just real` green on 2026-12-26.
- `m23.3` is closed (`milestones/m23.3.md`, `issues/0018`): fixed-position non-shifting error toast stack in `burk serve` (`role="alert"`, manual `×` dismiss, 6 s auto-dismiss, dedupe, 3-toast cap), removing inline `.message` elements while keeping unreadable-pack row errors and inline status lines intact; `just check` green (328 TS tests, 111 e2e in 20.78 s) and `just real` green on 2026-12-26.
- `m24.1` is closed (`milestones/m24.1.md`, `decisions/0035`): pure-Go PCM `.wav` + optional `ffmpeg` `.ogg`/`.mp3`/`.flac` leading/trailing silence trimming (`-50 dB`, `5 ms` pad), `burk export --trim`, `strip_audio_silence` in `config.json`/`/api/settings`, `GET /raw/{id}?trim=1`, and `POST /api/export` `trim`; `just untouched aafdfbb` clean, `just check` green (328 TS tests, 111 e2e in 20.45 s), and `just real` green on 2026-12-26.
- `m24.2` is closed (`milestones/m24.2.md`, `issues/0010`): `[trim]` toggle in audio preview, `strip silence` toggle + mode-conflict message in `bag` export, and `strip audio silence` default in `settings`; `just check` green (336 TS tests, 114 e2e in 20.69 s), `just real` green, and reviewer `NO FINDINGS` on 2026-12-26.
- `m24.3` is closed (`milestones/m24.3.md`, `issues/0015`): client-side bounded waveform decode queue + 512-entry LRU peak cache rendering `112 × 64` `barsPath` waveforms with duration on `128 px` audio tiles in `assets` and `bag` → `to review` (reused by `audio_viewer`); `just check` green (346 TS tests, 116 e2e in 22.86 s), `just real` green (211 packs, 132,535 assets: 9.08 s cold, 2 ms refresh), and reviewer `NO FINDINGS` on 2026-12-26.
- `m25.1` is closed (`milestones/m25.1.md`, `issues/0011`): procedural articulated mannequin in `viewer3d.js` (`mannequin.ts`) attached directly to bones/animated nodes for mesh-less `.fbx` and `.glb` clips in both live viewports and cached 3d thumbnails; `just check` green (358 TS tests, 118 e2e in 26.13 s), `just real` green (211 packs, 132,535 assets: 9.12 s cold, 2 ms refresh), and reviewer `NO FINDINGS` on 2026-12-26.
- `m25.2` is closed (`milestones/m25.2.md`, `issues/0012`): graceful 3d viewer loading showing cached `/thumb/{id}` poster (hidden on 404) and terse `loading` indicator until `openScene()` paints the first live frame with zero post-removal resize flash; `just check` green (365 TS tests, 119 e2e in 30.22 s), `just real` green (211 packs, 132,535 assets: 9.10 s cold, 2 ms refresh), and reviewer `NO FINDINGS` on 2026-12-26.
- `m26.1` is closed (`milestones/m26.1.md`, `issues/0004`): `burk diff <old-pack> <new-pack>` (`--json`) comparing zips/folders/indexed packs by path, size, and `crc32`, and `burk pack-rename <old-key> <new-key>` (`--dry-run`, `--json`) migrating `licences.json`, `tags.json`, and `shortlists.json` under locks with idempotent per-file conflict checks; `just untouched 3709221` clean, `just check` green (365 TS tests, 119 e2e in 30.16 s), and `just real` green (211 packs, 132,535 assets: 9.06 s cold, 2 ms refresh) on 2026-12-26.
- `just real` cold full index budget bumped to 10 s (real collection grew to 210 packs / 129,564 assets; 8.57 s cold, 2 ms refresh on 2026-12-24).
- `assets/CuiGames_Accessory_Kit_Muzzles_Charms_FX.zip` in the collection is broken and listed as unreadable.

## open issues

`0005`, `0013`, `0014`, `0016`, `0017`, `0019` in `docs/issues/`. (`0001` closed in `m19`, `0002` closed in `m21`, `0003` closed in `m20`, `0004` closed in `m26.1`, `0006` closed in `m22.3`, `0007`–`0008` closed in `m22.2`, `0009` closed in `m23.2`, `0010` closed in `m24.2`, `0011` closed in `m25.1`, `0012` closed in `m25.2`, `0015` closed in `m24.3`, `0018` closed in `m23.3`.)
