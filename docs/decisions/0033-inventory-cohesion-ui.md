# 0033 — inventory cohesion ui (2026-12-25, agreed)

**decision.** `m22` replaces `burk serve`'s previous screens with one cohesive, click-driven inventory drawn in figma (`https://www.figma.com/design/MGkQCc0VBcrv59htvRy0XD/burk`, page `4 · screens` → section `m22 · inventory`, node `55:52174`). the old `search`, `asset`, `pack`, and `export` sections were removed from `4 · screens` so `m22 · inventory` is the single visual source of truth.

## 1. immovable three-zone layout

every view lands inside the exact same three areas (`1440 × 900` desktop-first, `decisions/0030`):

- **toolbar** (`1440 × 64`, static across all views):
  - **left:** `[jar] burk` logo.
  - **dead center (fixed `520 px` width):** 1-bit `magnifier` SVG icon, removable active filter tokens (`[collectible ×]`, `[kenney-1-bit ×]`), text input, and macOS-style **`all` | `this view`** scope toggle. no `"find"` label, no `[/]` keycap.
  - **right (grouped together — never split across the search bar):** four identical `36 × 36` square icon slots with centered, uncropped 1-bit pixel icons:
    1. `assets` (`coins`)
    2. `packs` (`zip_folder`)
    3. `bag` (`loot_bag`) with a **capped `99+` top-right corner badge** (`2 px` `--surface` cutout) so the icon never shifts or crops even with 1,000s of items
    4. `settings` (`gear`)
- **inventory** (`1032 × 746`, `y = 130..876`): interchangeable per view; per-view `42 px` tabs sit directly above it (`y = 88..130`) when a view has tabs (`settings` has no tabs).
- **sidebar** (`336 × 746`, `y = 130..876`): interchangeable per view; **exact same top, bottom, and height as the inventory frame (excluding the tabs)**.

## 2. click-only ui (supersedes keyboard-first browser rules)

- drop the permanent `keys` legend panel from every view.
- drop keycap badges (`[/]`, `[enter]`, `[x]`, `[p]`, `[r]`, `[u]`) and keyboard-first browser navigation — clicks are enough. this supersedes `decisions/0015`, `0020`, `0022`, and `0025` for the web UI.

## 3. zero middots, zero filler, zero duplication

- no middots (`·`) anywhere in counts, metadata, or headings.
- no redundant field labels (`kind`, `pack`, `licence`, `size`, `tags`, `not indexed`).
- metadata marks hug their text with uniform compact padding (`7 × 2 px`, never fixed wide pills).
- never duplicate stats, status marks, or previews between the main inventory and the sidebar.
- never invent descriptions or sublines not backed by real index data.

## 4. 1-bit cc0 pixel icons & font note

- toolbar and preview-toolbar glyphs use 1-bit pixel icons from CC0 `~/piwa/kamjapowered/assets/1-bit_Pixel_Icons.zip`, converted to monochrome 16×16 SVGs (white pixels only, CSS `mask-image` over `currentColor` so dark/light tokens apply automatically) under `view/ui/static/sprites/` — same CC0/free-asset exception as the OFL fonts in `decisions/0013`:
  - `magnifier`: `Sprites/Software_Magnifier_Zoom_Looking_Magnifying_Glass.png`
  - `coins` (assets): `Sprites/RPG_Coins_Gold_Currency_Money_GP_1.png`
  - `zip_folder` (packs): `Sprites/Software_File_Folder_Archive_Compressed_ZIP_RAR.png`
  - `loot_bag` (bag): `Sprites/RPG_Loot_Bag_Money_Coins_Purse.png`
  - `gear` (settings): `Sprites/Software_Options_Settings_Cogwheel_Gear_Mechanics.png`
  - `expand`: `Sprites/Software_Window_Fullscreen_Mode_Select_1.png`
  - `copy`: `Sprites/Software_Clipbaord_List_File_Copy_Paste.png`
  - `play`: `Sprites/Arrows_Media_Controls_Play_Triangle.png`
  - `pause`: `Sprites/Arrows_Media_Controls_Pause.png`
  - `loop`: `Sprites/Arrows_Media_Controls_Loop_Reload_Refresh.png`
  - `trim`: `Sprites/Cosmetics_Tool_Scissors_Hairdresser_Haircut.png`
- **pixel font (`monogram`, agreed in `m22.3`):** `monogram.zip`'s `credits.txt` confirms CC0 ("Monogram is a free and Creative Commons Zero pixel font, made by Vinícius Menézio"). Bundle `monogram-extended.ttf` (or `.woff2`) + `monogram-CC0.txt` in `view/ui/static/fonts/` and use `"monogram"` for the pixel text styles (`--display`, `--title`, `--ui`, `--ui-small`, keeping `Karla` for `--body` and `--small`), replacing `Pixelify Sans` in the web UI. Figma cloud MCP stays on `Pixelify Sans`.

## 5. standardized 4-zone asset sidebar (`336 × 746`)

identical vertical coordinates across all five asset types (`image`, `audio`, `font`, `model`, `other`; Figma `74:54739`) so nothing shifts as you click through the grid:

1. **zone 1 — pure preview (`300 × 240`, zero overlaid controls):**
   - `image`: checkerboard + pixel-scaled sprite.
   - `audio`: **seekable pixel waveform** — the waveform itself is the timeline (click/drag directly to seek; played bars `--accent`, unplayed `--edge`).
   - `font`: live specimen (`Aa Bb Cc`, uppercase, digits).
   - `model`: live 3D orbit viewport (`.glb` / `.fbx` / `.obj`).
   - `other` / not indexed: `.ext` placeholder.
2. **zone 2 — reserved preview toolbar (fixed `32 px` directly below preview on every type):**
   - `image`: scale (`×20`) + `[expand]`.
   - `audio`: `[play]` + `[loop]` + `[trim]` (silence strip, wired in `m24`) + `0:01 / 0:04` + `[expand]`.
   - `font`: editable sample input + `[expand]`.
   - `model`: `[play]` + `[loop]` + clip selector dropdown (outside the preview box) + `[expand]`.
   - `other`: empty reserved `32 px` slot.
3. **zone 3 — identity, metadata, tags:** file name (`title`), clickable pack link (`--accent`; 1-click filters `assets` with a removable `[pack ×]` token in the search bar), uniform hug-width metadata marks (`11 × 9` / `0.4 s` / `ttf` / `3 clips`, size, licence), and tag marks + `+` (omitted when not indexed).
4. **zone 4 — bottom actions (pinned, `36 px`):** `put in bag` (or `take out`) + `[copy]` icon button (omitted when not indexed; swapped to `pick` / `reject` in `bag → to review`).

## 6. expanded viewer (`assets (expanded)`)

- clicking `[expand]` opens the full-size live preview (`996 × 666`) + its `32 px` viewer toolbar (`×` collapses back to the grid at the exact scroll/selection) inside the `inventory` frame (Figma `111:57558`).
- the sidebar drops the duplicated small preview and preview toolbar, and shows the full relative file path (`Tiles/Colored/gem_blue.png`) under the pack link.

## 7. packs view (`issues/0007`)

- tabs: `all`, `unconfirmed` (packs without a confirmed licence in `licences.json`), `unreadable` (Figma `85:54845`).
- inventory: single-line scrollable pack rows with `40 × 40` **content-aware thumbnails** (2×2 sprite mosaic for 2D packs, 3D icon for model packs, audio icon for SFX packs, accent `×` for unreadable packs — never the repeated burk jar logo), pack name, right-aligned unboxed asset count and size (no repeated `zip` pills), and a single licence/status mark. only unreadable packs show a second line with their real error reason (`zip: not a valid zip file`).
- sidebar (no duplicated row stats/status, no nested-packs box, no sprawling radio list): 4-slot asset sample preview strip, pack name, tags (`+`), compact licence file select (`License.txt ▾`) + label input + `confirm`, and pinned `open pack`. double-clicking a pack row or clicking `open pack` opens `assets` filtered by a removable `[pack ×]` token in the search bar.

## 8. unified bag view (`issues/0006`)

- `bag` and shortlists share one view behind the `bag` toolbar slot with two tabs: **`selected`** and **`to review`**.
- **`selected`** (Figma `100:56192`): export staging rows (`40 × 40` thumb, asset name, destination path like `sprites/pickups/pickup_gem_blue.png`, status mark **`new`** / **`in game`** / **`conflict`** — never `"there"`, and `×` remove). sidebar holds `game` select + game path, `folder` input (not repeated on every row), plan counts (`new`, `in game`, `conflict`), and pinned `export` + `empty bag`.
- **`to review`** (Figma `100:56593`): open agent shortlists rendered as plain **grouped section headings** (shortlist name + optional note directly underneath + `128 px` slots, rejected items dimmed — no dropdown), paired with the standardized 4-zone asset sidebar (`pick` / `reject` in zone 4).

## 9. settings view (`m22.4`)

- no tabs (Figma `113:57887`).
- inventory: `asset roots` (list + remove + add), `games folder`, `theme` (`system` | `dark` | `light`), `defaults` (`strip audio silence` wired in `m24`, `animation mannequin` dropped in `m25.1`: the procedural mannequin attaches by itself to animation-only 3d files), and `save`.
- sidebar: `cache` (`rebuild index`, `clear thumbnails`) and `semantic search` (`off` | `on`, `run sidecar`, wired in H3 `0005`).

**why.** usage after `m21` (`issues/0006`–`0008`) showed bolted-on screens, middots, filler text, repeated chrome, and too many clicks. designing every zone from scratch in figma produced a calmer, symmetric, click-driven inventory.

**consequences.**
- `m22.2` implements the immovable shell, toolbar, `assets` standardized sidebar + expanded viewer, and `packs` view.
- `m22.3` implements the unified `bag` (`selected` + `to review`) view and retires the separate bolted-on `/shortlists` chrome.
- `m22.4` implements the `settings` view (`roots`, `games`, `theme`, `cache` actions); `m24`, `m25`, and H3 `0005` wire their controls into `settings` and the audio preview toolbar without redesigning any screen.
