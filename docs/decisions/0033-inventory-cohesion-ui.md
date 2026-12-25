# 0033 — inventory cohesion ui (2026-12-25, agreed)

**decision.** `m22` redesigns `burk serve` around one immovable three-zone layout drawn in figma (`4 · screens` → `m22 · inventory`):

1. **immovable zones.** every view lands inside the same three areas:
   - **toolbar** (`1440 × 64`, static): `[jar] burk` on the left, a centered fixed-width (`520 px`) search bar (`magnifier` icon, active filter tokens like `[collectible ×]` or `[kenney-1-bit ×]`, and macOS-style `all` | `this view` scope toggle — no `"find"` text, no `[/]` keycap), and four uniform `36 × 36` pixel icon slots grouped on the right (`assets`, `packs`, `bag` with capped `99+` corner badge, `settings`).
   - **inventory** (`1032 × 746`, with `42 px` per-view tabs above it when the view has tabs).
   - **sidebar** (`336 × 746`): exact same top, bottom, and height as the inventory frame (excluding the tabs).
2. **click-only ui.** drop the permanent `keys` legend panel and drop keycap badges / keyboard-first navigation (`decisions/0015`, `0020`, `0022`, `0025` superseded for the browser ui; clicks are enough).
3. **zero middots and zero filler text.** no middots (`·`) in counts or metadata, no redundant field labels (`kind`, `pack`, `licence`, `size`, `tags`), no invented pack descriptions, and no duplicated stats between a list row and its sidebar. metadata pills hug their text with uniform compact padding.
4. **standardized 4-zone asset sidebar (`336 × 746`).** identical vertical coordinates across `image`, `audio`, `font`, `model`, and `other`:
   - zone 1: pure `300 × 240` preview (no overlaid controls; audio renders a seekable pixel waveform).
   - zone 2: fixed `32 px` preview toolbar directly below (`image`: scale + `[expand]`; `audio`: `[play]`, `[loop]`, `[trim]`, time, `[expand]`; `font`: sample input + `[expand]`; `model`: `[play]`, `[loop]`, clip selector, `[expand]`; `other`: empty reserved `32 px` slot).
   - zone 3: file name, clickable pack link, uniform metadata marks, tags (`+`).
   - zone 4: pinned `36 px` bottom actions (`put in bag` / `take out` + `[copy]`, or `pick` / `reject` in `to review`; omitted for non-indexed files).
   - clicking `[expand]` opens the full-size viewer inside the `inventory` frame (dropping the duplicated small preview from the sidebar and showing the full relative path instead).
5. **packs view (`0007`).** `packs` toolbar slot opens the pack list (`all`, `unconfirmed`, `unreadable` tabs); each row shows a `40 × 40` content-aware preview thumbnail, pack name (plus the real error line only for unreadable packs), right-aligned unboxed asset count and size, and a single licence/status mark. the sidebar shows a 4-slot asset sample preview, pack name, tags, compact licence file select + label + `confirm`, and pinned `open pack`.
6. **unified bag (`0006`).** `bag` and shortlists share one view behind the `bag` toolbar slot with two tabs:
   - `selected`: export staging rows (`thumb`, `name`, destination path, `new` / `in game` / `conflict` mark, `×`) with `game` select, `folder` input, plan counts, `export`, and `empty bag` in the sidebar.
   - `to review`: open agent shortlists rendered as plain grouped section headings (shortlist name + optional note + `128 px` slots, rejected dimmed — no dropdown), paired with the standardized 4-zone asset sidebar (`pick` / `reject` in zone 4).
7. **settings view.** `settings` gear slot opens `asset roots`, `games folder`, `theme` (`system` | `dark` | `light`), and `defaults` (`strip audio silence`, `animation mannequin`) + `save` in the main panel, and `cache` (`rebuild index`, `clear thumbnails`) + `semantic search` (`off` | `on`, `run sidecar`) in the sidebar. controls for future milestones (`m24`, `m25`, `0005`) are wired as those milestones land.
8. **1-bit cc0 pixel icons.** toolbar and preview-toolbar glyphs use 1-bit pixel icons from CC0 `1-bit_Pixel_Icons.zip` converted to monochrome SVGs in `view/ui/static/sprites/` (same CC0/free-asset exception as the OFL fonts in `decisions/0013`).

**why.** usage after `m21` (`issues/0006`–`0008`) showed the UI had accumulated bolted-on screens, middots, filler text, repeated chrome, and too many clicks to inspect assets or browse packs. designing every zone from scratch in figma produced a calmer, symmetric, click-driven inventory.

**consequences.**
- `docs/design.md` is updated to match `m22 · inventory`.
- `m22.2` implements the immovable shell, toolbar, `assets` standardized sidebar + expanded viewer, and `packs` view.
- `m22.3` implements the unified `bag` (`selected` + `to review`) view and retires the separate `/shortlists` bolted-on chrome.
- `m22.4` implements the `settings` view (`roots`, `games`, `theme`, `cache` actions).
