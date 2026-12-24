# 0015 — the search screen (2026-11-10, agreed, delegated)

**decision.** the search screen as built in m15.4, where figma and `design/ui.md`
left a choice (`decisions/0014`). the tester's:

- the slot keeps the class `tile`; its face is `.face.frame`, `.selected`.
- the chosen panel shows only while a slot is selected; its place is kept
  (`decisions/0020`).
- the keys panel lists `/ arrows enter space x` with results, `/` alone else
  (the start has results now: `decisions/0019`).
- the bag shows at least 10 slots (whole rows of five past that); the bar's bag
  counter links to `/export`.
- the all tab is the sum of the kinds' counts; nothing found
  quotes with curly quotes. a file's face is `.ext`; a licence `not confirmed`.
- space plays the selected audio, and stops it while it plays.

the builder's and the review's:

- **sprites are files**: `static/sprites/*.svg`, figma's drawings, one path per
  colour, behind `GET /sprites/{name}` (svg only). a one-colour glyph is a css
  `mask-image` over `currentColor`, so it takes the tokens; a coloured sprite a
  `background-image`. never an `<img>`: a slot's img is the asset's thumbnail.
- **css by screen**: `style.css` keeps the tokens, fonts, frame and shared
  parts; `static/css/<screen>.css` the rest, behind `GET /css/{name}`, linked
  after it. only `style.css` declares tokens or colours (`view/ui/css_test.go`).
- an audio's chosen panel offers play / stop (space) instead of open, as
  figma's one-kind frame shows. a bag slot shows its kind as a slot does.
- the side reads each pack once per search: every api request refreshes the
  index, and arrows would ask once per slot.
- the tabs are `role=tab`, controlling the panel (`role=tabpanel`). they are
  reached by tab and switched by enter or space, not arrows: arrows move the
  grid's selection on this screen, and one key with two meanings is worse.
- an image's face draws at the largest whole scale in 100 px (40 in the bag).
- the gap right of and below a slot is that slot's to click (a `::after`).
- a focused frame draws its ring inside (`outline-offset: -6px`): the
  clip-path cuts anything outside.
- the licence fact is the label, else the file's name, else `no licence file`.

**why.** figma wins over taste. where it shows no behaviour, the smaller change.

**revisit** when m15.5–m15.7 reuse the bar, keys panel, focus ring and css split.
