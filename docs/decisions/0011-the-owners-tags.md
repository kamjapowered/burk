# 0011 — the owner's tags (2026-11-09, agreed)

**decision.** a **tag** is a word the owner gives an asset or a whole pack (`ui`,
`medieval`, `cozy`). tags live in `~/.config/burk/tags.json`, keyed by locator
(an asset) or pack key (every asset in it), never by id. `burk tag <id|pack>
<word>...` adds, `--remove` removes, `burk info` shows them. on refresh the tags
are copied into the index's fts text, so a tag word matches in `burk search` like a
word of the name; `--tag <word>` filters to tagged assets only. the viewer
shows and edits them through the same service (phase c).

**why.** the owner wants to find assets by their own keywords, which names and
folders do not hold. the brief kept tags for "later, only when a game asks for
it"; the owner moved them into v1 on 2026-11-09. what the owner types is the owner's,
so it cannot live in the cache (`decisions/0002`): the same shape as
`licences.json` (`decisions/0006`'s reasoning), locked the same way.

**consequences.** a third owner file in `~/.config/burk`. a tag edit marks the
tagged packs changed for the next refresh, so their fts rows are rewritten.
moving or renaming a pack orphans its tags, as it would its licence; `burk tag
--orphans` is not built until that happens. no tag hierarchy, no colours, no
suggestions.

**revisit if** tagging by hand is too slow for 118k assets: then tags on folders
inside a pack (a locator prefix), before anything smarter.
