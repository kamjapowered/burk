# ui

the screens and their rules: behaviour, layout, what each screen shows. the look is `decisions/0013` and `decisions/0033`, drawn in figma; the code stays the truth of what is built.

figma: `https://www.figma.com/design/MGkQCc0VBcrv59htvRy0XD/burk`. page `4 · screens` → section `m22 · inventory` holds the current dark and light frames (`assets`, `packs`, `bag (selected)`, `bag (to review)`, `assets (expanded)`, `settings`, plus `sidebar asset types`). read a frame with the figma mcp (`get_screenshot`, `get_design_context`) before building its screen.

## rules

- **immovable three-zone layout.** every view lands inside the same three areas (`1440 × 900` desktop-first, `decisions/0030`):
  - **toolbar** (`1440 × 64`, static): `[jar] burk` logo on the left; centered fixed-width (`520 px`) search bar (`magnifier` icon, active filter tokens like `[kenney-1-bit ×]` and repeatable `[sfx ×]` `[collectible ×]` tag tokens, and `all` | `this view` scope toggle — no `"find"` label, no `[/]` keycap); four uniform `36 × 36` 1-bit pixel icon slots grouped on the right (`assets`, `packs`, `bag` with capped `99+` corner badge, `settings`).
  - **inventory** (`1032 × 746`, with `42 px` per-view tabs sitting above it when a view has tabs).
  - **sidebar** (`336 × 746`): exact same top, bottom, and height as the inventory frame (excluding the tabs).
- **the assets are the page.** the chrome is paper and one accent; colour belongs to the art. pixel art is drawn with `image-rendering: pixelated`, on the checkerboard (`--tile` and `--check`, 16 px squares).
- **fixed slots:** 128 px face + 24 px name, gap 16, so virtualization stays arithmetic.
- **audio slots show their sound:** a `128 px` audio slot (`assets`, `to review`) is its waveform (`--muted` bars) over its length, the whole file whatever `trim` says; the speaker stands in until it is decoded, and stays for a file that cannot be decoded or is over `48 MiB`, with no error. two sounds decode at once and the peaks are kept until reload, shared with the previews. `40 px` slots keep the speaker.
- **font slots show their typeface:** `128 px` font slots show `Aa` in the font once loaded; failed or oversized fonts keep the generic `Aa` without an error. two fonts load at once, with a bounded cache shared by previews; `40 px` slots stay generic.
- **3d slots stay smooth while scrolling:** `128 px` model and animation slots debounce off-screen thumbnail generation, abort fetches for detached tiles, re-check DOM connection before main-thread parsing and WebGL snapshots, prioritize visible/recent tiles, and skip files over `32 MiB` without an error.
- **click-driven ui with media shortcuts.** no `keys` legend panel and no keycap badges (`decisions/0033`). a single click selects an asset or pack into the sidebar; clicking `[expand]` (or pressing `Enter` on the selected asset when focus is not in an input, button, link, or open dropdown) opens the full-size viewer inside the inventory frame; pressing `Space` plays or pauses the active audio, video, or 3D animation viewer (without hijacking inputs, buttons, links, or open dropdowns); double-clicking a pack row (or clicking `open pack`) opens that pack's assets in `assets` with a removable `[pack ×]` token in the search bar.
- **zero middots and zero filler.** no middots (`·`) in counts or metadata, no redundant field labels (`kind`, `pack`, `licence`, `size`, `tags`), no invented pack descriptions, and no duplicated stats between a list row and its sidebar. metadata marks hug their text with uniform compact padding.
- **dark by default, light by `prefers-color-scheme` or `settings` theme.** tokens are css custom properties in `style.css`, named as the figma variables; nothing else is a colour.
- **dropdowns:** framed burk controls open a viewport-positioned listbox, using the same tokens in both themes. the whole trigger opens it; keyboard navigation and outside-click dismissal work throughout the app.
- **errors:** transient errors appear in a fixed bottom-right alert stack, without moving the shell. each toast can be dismissed with `×`, expires after six seconds, refreshes when repeated, and the stack holds at most three. unreadable-pack errors and non-error bag and settings status lines remain inline.
- **words:** lowercase, verbs on buttons, terse labels, no flavour text. export plan statuses are `new`, `in game`, `conflict`.

## every view

- **`assets` (`/`):**
  - tabs: `all`, `image`, `audio`, `video`, `model`, `animation`, `font`, `other` with unified tag counts (`all` uses distinct asset total to avoid double-counting multi-kind assets).
  - inventory: header row with count (`n found` / `n assets`) and a compact horizontal browsable tag-filter strip (`.tag-strip`, sorted by count descending then name, non-zero counts in the current view/tab, zero middots) whose chips toggle repeatable `[tag ×]` tokens in the centered search bar, above the 7-column `128 px` slot grid. active tag/pack filters live as removable tokens inside the centered search bar.
  - sidebar (standardized 4-zone inspector across all asset types):
    1. **preview (`300 × 240`, pure content, no overlaid controls):** checkerboard image, seekable pixel waveform (audio), inline `<video>` player (video), live specimen (font), 3D orbit viewport (`.glb`/`.fbx`/`.obj`, an `.obj` in neutral grey; one with a skeleton but no mesh, or only a placeholder one, plays on a procedural grey mannequin, its thumbnail too; until the first live frame, the cached thumbnail, if any, stands under a `loading` mark, here and expanded), or `.ext` placeholder (other / not indexed).
    2. **preview toolbar (fixed `32 px` directly below preview):** `image`: scale (`×20`) + `[expand]`; `audio`: `[play]`, `[loop]`, `[trim]` (pressed = silence stripped; starts from the `strip audio silence` default) joined to its silence threshold dropdown (one control, a shared seam) (`-50 dB`, `-40 dB`, `-36 dB`, `-30 dB`, starting from `audio_trim_db`), time, `[expand]`; `video`: `[play]`, `[loop]`, time, `[expand]`; `font`: editable sample input + `[expand]`; `model`: `[play]`, `[loop]`, clip selector, `[expand]`; `other`: empty reserved `32 px` slot.
    3. **identity + metadata + tags:** file name, clickable pack link (filters `assets` to that pack), uniform hug-width metadata marks (dimensions/duration/clips, size, licence), removable owner tag marks (`tags` / `pack_tags`) alongside muted read-only clickable derived tag marks (`derived_tags`, deduplicated against owner tags, no remove `×`) + `+` (omitted when not indexed).
    4. **bottom actions (pinned, `36 px`):** `put in bag` (or `take out`) + `[copy]` icon button (omitted when not indexed).
- **`assets (expanded)` (`/a/<id>` or clicking `[expand]`):**
  - inventory: full-size live preview (`996 × 666`) + the same `32 px` viewer toolbar below (`×` collapses back to the grid at the exact scroll/selection).
  - sidebar: drops the duplicated small preview and shows file name, pack link, full relative path, metadata marks, tags, and pinned `put in bag` + `[copy]`.
- **`packs` (`/packs`):**
  - tabs: `all`, `unconfirmed`, `unreadable` with counts.
  - inventory: single-line scrollable pack rows (`40 × 40` content-aware thumbnail — 2×2 sprite mosaic / 3D / audio / accent `×` for broken — pack name, right-aligned unboxed asset count and size, single licence/status mark). only unreadable packs show a second line with their real error reason.
  - sidebar: 4-slot sample preview strip of pack assets, pack name, tags (`+`), compact licence confirmation (`License.txt ▾` file select + label input + `confirm`, or confirmed link + label), and pinned `open pack`.
- **`bag` (`/bag`, `/export`, `/shortlists`):**
  - tabs: `selected` (export staging) · `to review` (agent shortlists).
  - `selected`: rows showing `40 × 40` thumb, asset name, destination path, status mark (`new`, `in game`, `conflict`), and `×` remove. sidebar holds `game` select + game path, `folder` input, `strip silence` toggle (starts from the default; re-plans on press; a row conflicting with its own other mode says `different trim mode`), plan counts (`new`, `in game`, `conflict`), and pinned `export` + `empty bag`. opening `bag` without a configured games folder does not raise an error toast; attempting to export without one points to `settings`.
  - `to review`: open shortlists rendered as plain grouped section headings (shortlist name + optional note + `128 px` slots, rejected items dimmed — no dropdown). sidebar uses the exact same standardized 4-zone asset inspector with `pick` / `reject` in zone 4.
- **`settings` (`/settings`):**
  - no tabs. inventory holds `asset roots` (list + remove + add), `games folder`, `theme` (`system` | `dark` | `light`), and `defaults` (`strip audio silence` joined to its silence threshold dropdown for `audio_trim_db`, `hide dotfiles`) + `save`. saving a changed `hide dotfiles` rebuilds the live index so hidden paths leave or return to assets, packs and their counts immediately. sidebar holds `cache` (`rebuild index`, `clear thumbnails`), `credits` (bundled free/CC0/OFL/MIT assets), and `semantic search` (`off` | `on`, `run sidecar`, wired in H3 `0005`).
