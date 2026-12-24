# 0008 — no figma: the ui is designed in code (2026-11-09, replaced by `0012` on 2026-11-10)

**decision.** unlike kamawan, sike and poki, burk's screens are not drawn in figma
first. `design/ui.md` lists the screens and their rules; the code is the design,
and a screen is reviewed in the browser against the real collection.

**why.** burk is tooling (the brief: "vibecoded … not something i want to learn").
its screens are a grid, a detail, a pack page and an export tray, judged by how
fast they find an asset, not by how they look. the assets themselves are the
content, and they only exist in the browser.

**consequences.** the design system is a handful of css custom properties in
`style.css`. visual feedback comes from using it, recorded as milestones.

**revisit if** the owner wants to shape the screens before they are built.
