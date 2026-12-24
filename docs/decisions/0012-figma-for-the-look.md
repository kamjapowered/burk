# 0012 — the look is shaped in figma (2026-11-10, agreed)

replaces `decisions/0008`.

**decision.** burk's screens get their look in a figma file the owner links.
an agent drafts it first, from `design/ui.md` and the screens as built (the e2e
screenshots); the owner refines it there; then agents build that version.
figma holds the look: layout, spacing, type, colour, states. `design/ui.md` keeps
the rules and the behaviour (keys, routes, what each screen must show), and the
code stays the truth of what is built. figma variables carry the same names as
the tokens in `style.css` (`--bg`, `--surface`, `--line`, `--ink`, `--muted`,
`--accent`, `--tile`, plus whatever the design adds), so one maps onto the other.

**why.** the pilot (m15, 2026-11-09): the owner found the screens needed a lot of
improvement. judging them only in the browser after they are built put every
visual decision on the agents; the owner wants to shape them first. 0008's own
"revisit if" names this case.

**consequences.**
- the stack does not change: no framework, no packages, `h()` and `style.css`.
  a design that needs one is pushed back to figma, not built.
- the browser checks stay behaviour, not pixels (`decisions/0009`); the screenshots
  they write are what the owner compares against figma.
- a screen milestone after this one starts from its figma frame; one without a
  frame goes back to the owner.

**revisit if** keeping figma and the code in step costs more than it saves: then
figma for new screens only.
