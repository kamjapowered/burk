# burk

a local tool to explore every asset pack i own and export assets into the game being built.

the name is swedish for jar.

## users

two users, two interfaces, one index:

- me, in the browser: browse, search and preview everything, then pick what a game needs.
- agents, in the terminal: find assets in a few hundred tokens instead of opening zips, and propose them for a game.

it is local only, always: most packs are paid and their licences forbid redistribution. it is vibecoded: tooling, not something i want to learn.

## what it does

- reads zipped and loose packs the same way, without extracting anything.
- scans the roots listed in `~/.config/burk/config.json`; `--root <path>` overrides them for one run.
- what a pack is, under each root: every zip at any depth; every top-level folder, minus the zips inside it; loose files at the top, as one pack named after the root.
- indexes every zip, including zips nested in zips, and every loose file.
- searches and filters by type, pack, name and tag.
- previews images (png, jpg, gif, svg), audio (wav, ogg, mp3, flac) and fonts (ttf, otf).
- shows each pack's licence. names vary, so burk proposes candidates and i confirm by hand.
- exports into `games/<name>/assets/` with a manifest of each file, its pack, its path in the zip and its licence. it can re-export from the manifest and does not copy twice.
- agents never open the zips: only burk does, to index, preview and export.

## scope

the named risk is scope creep. nothing joins unless a game needs it.

- later, only when a game asks: sprite sheet slicing, duplicate detection.
- never previewed: formats only their own app reads (`.uasset`, `.umap`, `.blend`, `.flp`). they are listed.
- never opened: `.rar`, `.7z`, `.unitypackage`. they are listed as not indexed.
- wishes under consideration are in `docs/issues/`.
