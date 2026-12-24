# ui

the screens and their rules: behaviour, keys, what each screen shows. the look is
`decisions/0013`, drawn in figma; the code stays the truth of what is built.

figma: `https://www.figma.com/design/MGkQCc0VBcrv59htvRy0XD/burk`. page
`4 · screens` holds every frame below as `burk / light / <name>` and
`burk / dark / <name>`, grouped in sections `search`, `asset`, `pack`, `export`.
read a frame with the figma mcp (`get_screenshot`, `get_design_context`) before
building its screen.

## rules

- **the assets are the page.** the chrome is paper and one accent; colour
  belongs to the art. pixel art is drawn with `image-rendering: pixelated`, on the
  checkerboard (`--tile` and `--check`, 16 px squares; 8 px in a bag slot).
- **fixed slots**: 128 px face + 24 px name, gap 16, so virtualization stays
  arithmetic (`engineering/technical-design.md`).
- **one click, one answer.** hover does nothing. a click selects a slot (its gap
  included), a double click or enter opens it; space plays (or pauses) audio;
  `x` puts it in the bag or takes it out. a slot is a link to `/a/<id>`: ctrl, cmd or middle
  click is the browser's, a new tab. the mouse does what the keys do: every
  keycap in a keys panel is a button pressing its key (`arrows` is →); a bag
  slot selects its asset (in the grid, else in the chosen panel, whose
  place is kept so the bag never moves), opens on a double click, and has a
  take out in its corner, always shown (`decisions/0020`).
- **the grid keeps its place.** each kind tab keeps its spot (its scroll and
  selected slot) while the query is the same, on a tab click and on back and
  forward; a switch keeps the selected asset selected and in view when the new
  tab holds it. back from an asset, its slot is selected and focused. a new
  query starts at the top (`decisions/0021`).
- **moving without going back.** an asset page opened from a grid steps with
  ← and → through that grid's order (↑ ↓ do nothing), replacing the url, so
  one back lands on the asset stepped to; a page loaded by url has no steps
  (`decisions/0022`).
- **x toggles.** `x` and its button put in the bag or take out, everywhere;
  the button and the keys' x row say which: "put in bag" or "take out".
- **picking many.** shift-click and shift-arrows pick the slots from the
  last plain selection to the one moved to, all selected; the side shows
  "n picked" in the chosen panel's place (atop the pack page's side) with
  one button, and `x` puts them all in, or takes them all out when all are
  in. a plain click or arrow, or esc, picks one again (`decisions/0025`).
- **keyboard first.** `/` focuses find, arrows move, enter opens, escape goes
  back. every screen ends its side column with a **keys** panel listing exactly
  the keys that work there.
- **dark by default**, light by `prefers-color-scheme`. tokens are css custom
  properties in `style.css`, named as the figma variables; nothing else is a
  colour.
- **words**: lowercase, verbs on buttons, nouns on panels, no flavour text. the
  export tray is "the bag"; "add to export" is "put in bag".

## every screen

the bar on all of them: logo, `find` field (`/`), `pack` select, three counters
(coins: assets in the index, jars: packs, bag: assets in the bag). find
searches as it is typed into, a short pause after the last key, one history
entry per burst; the pack select applies on change (`decisions/0023`). each
screen titles the page: the words, `tag <tag>` or `every asset`, the file, the
pack, `export`, then ` · burk` (`decisions/0024`).

- **search · results** (`/?q=`): kind tabs (all, image, audio, font, model,
  archive, other) with counts, the active one joined to the panel; heading
  "n found" and the tag filter as a removable mark; the grid. side: the selected
  asset while a slot is selected (name, kind with dimensions or duration, pack,
  licence; open on enter, or for audio play / stop on space; put in bag), the
  bag (its slots, at least 10, "export to a game"), keys. the details are `decisions/0015`.
- **search · one kind**: a tab other than all is active.
- **search · start** (no words, no tag): the grid of every asset, by pack then
  path, under the kind tabs; heading "n assets"; the keys as with results. the
  pack select alone lists that pack's (`decisions/0019`).
- **search · nothing found**: every tab 0, "0 found", `nothing matches “<q>”`;
  keys `/` alone.
- **asset** (`/a/<id>`): heading the file name (and the scale, for images), the
  error line, the viewer; side: the pack (its facts: path, kind · ext, size,
  dimensions or duration, id; put in bag, open pack; copy id, copy export: the
`burk export` line an agent runs), tags (marks, an `add`
  field), keys (`←` `→` when opened from a grid, `x`, `esc`; `space` too for
  a sound). the viewer per kind:
  **image** whole-number scale on the checkerboard; **audio** play / pause
  (space), a progress bar a click seeks on, the time; **font** an editable
  sample, then the sample, the capitals, the small letters and digits, larger
  first; **model**, **other** "no preview" and the extension; **not indexed**
  (`.unitypackage`) the same, no put in bag, no tags, `esc` alone. the details
  are `decisions/0016`.
- **pack** (`/p/<key>`, `?kind=` the tab): tabs with the pack's counts (its
  nested packs included), heading jar + name + "n assets" (the active tab), its
  grid. side: about (kind, size, what is inside, its tags with remove and the
  `add` field, the nested packs linked), the licence, keys (arrows, enter,
  space, `x`, `esc`: back, or `/` when loaded). licence **not confirmed**: a
  `not confirmed` mark, "which file is the licence?", a radio list of the
  candidates best first (the best checked), "no licence file" as the last
  choice, "show all n" past the first three, a `label` field, one `confirm`
  button. **confirmed**: the file (a link) and the label. the details are
  `decisions/0017`.
- **export** (`/export`): heading "export the bag", the `game` select and its
  folder, a row per asset (slot, name, pack, `folder` field, the target file,
  its plan mark, remove). side: the plan (new, already there, conflict counts),
  `export`. states: **plan with a conflict** (export disabled, one line: give that
  file another folder, or remove it), **ready**, **done** ("exported n files into
  <game>", the plan now all already there, and "empty the bag", which empties
it and keeps the game), **empty bag** ("the bag is empty", the
  `x` key), **choose a game** (the select empty, its folder the games folder,
  rows with no target or mark, nothing counted, the line "choose a game", export
  disabled). keys `esc` alone: back, or `/` when loaded. the details are
  `decisions/0018`.

not drawn in figma, built in the same language: the error line (the font did
not load, a server error) in `--accent` under the heading, on the asset page;
choose a game, on the export screen.

## v2

- **glb**: on the asset page the viewer gains an orbit view (three.js); its grid
  slot shows a thumbnail rendered once by the browser.
