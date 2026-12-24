# 0016 — the asset page (2026-11-10, agreed, delegated)

**decision.** the asset page as built in m15.5, where figma and `design/ui.md`
left a choice (`decisions/0014`). the tester's:

- the side sits inside `section.asset`, beside the main panel.
- sizes are in base 1024, one decimal under 10 (`6.2 KB`), whole from 10.
- the heading shows a shrunk image's scale to 2 decimals (`×0.65`).
- the controls are figma's own player, not the browser's: play / pause keeps
  its place, a click on the progress bar seeks there, space plays.
- the keys are `x`, `esc` and `space` (a sound). not indexed has `esc` only,
  no tags panel, and `x` does nothing there.
- a font shows three lines: the sample, the capitals, the small letters and
  digits, larger first (figma's 56, 33.6, 22.4 px).
- a font that does not load and the server's errors (a refused tag, an id no
  asset has) go to the one error line under the heading.
- the facts are path, kind · ext, size, dimensions or duration, id; pack and
  crc32 are dropped (the pack is the panel's heading; crc32 is `burk info`'s).

the builder's:

- `viewer.ts` holds the viewers, `detail.ts` the page, `scale.ts` the image's
  scale (a slot's too, so no import runs in a circle); the page answers its
  own keys (`x`, space), `main.ts` only escape.
- the page waits for its pack (one more request) so the heading is its name.
- leaving the page pauses its `<audio>` (one taken out of the page plays on
  in chromium), drops its font's face and its image's observer
  (`e2e/asset_leave.test.ts`).
- a pause that cuts a play short is not an error; any other refused play is.
- the page's css is `static/css/asset.css`; the side's facts share `side.css`.
- a pack's tag is a mark without remove, as before; figma draws a × on every
  mark, but only the pack's page removes a pack's tag.

**why.** figma wins over taste. where it shows no behaviour, the smaller change.

**revisit** when m16 adds the glb orbit view to the viewer.
