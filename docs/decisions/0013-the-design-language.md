# 0013 — the design language (2026-11-10, agreed)

**decision.** burk's look is the figma file
`https://www.figma.com/design/MGkQCc0VBcrv59htvRy0XD/burk`, pages `2 · foundations`,
`3 · components`, `4 · screens`. it is a pixel inventory: assets are coins, packs
are jars, the export tray is **the bag**; results are 128 px slots under
minecraft-like kind tabs. the rules, in short (the file has the rest):

- **11 colour tokens**, light and dark: `bg surface tile check edge ink muted
  accent on-accent new there`. they replace `style.css`'s seven. conflict uses
  `accent`. every text pair passes wcag 2.2 aa (4.5:1), borders 3:1; the table is
  on the foundations page.
- **one frame**: a 2 px `--edge` with the corner pixel left out. pressable things
  (button, keycap) get one more pixel of edge at the bottom. selected: an accent
  edge plus a 2 px accent ring. no radius, shadow, gradient or bevel anywhere.
- **two fonts, six styles**: pixelify sans (display 24, title 16, ui 13, ui-small
  11) for the chrome; karla (body 13, small 11) for names, paths, facts.
- **12 components**: logo, heading, counter, keycap, button, field, tab, mark,
  slot, bag slot, viewer, row. a screen is these plus layout frames.
- **space**: 8, 16, 24. the layout: a 64 px bar, the main panel, a 336 px side
  column (context panel, the bag on search only, the keys legend).

**why.** the owner found the m14 screens generic. four themed drafts were drawn;
the owner picked parts of each (skafferi's colours, jar and key legend; the
inventory's tabs and counters; the archive's calm; the atelier's layout), then
asked for fewer parts, square pixels, checked contrast, every screen per kind, a
cleaner dark mode and a plain licence flow. this is that version.

**consequences.**
- `docs/design.md` keeps behaviour and points here for the look; its old
  "neutral greys, one accent, one bar" principles are gone.
- the fonts are woff2 files under `view/ui/static/fonts/`, each with its OFL
  licence beside it. they are free fonts, not bought assets, so the repo may hold
  them. served from `'self'`: the page csp does not change.
- the frame is one `border-image` (or an equivalent pixel-exact css) per kind;
  checked in chromium at 1× and 2× before any screen uses it.
- the placeholder sprites in figma are drawn there, never from a pack.

**revisit if** the frame cannot be drawn pixel-exact in css, or the owner's pilot
finds a screen slower to use than m14's.
