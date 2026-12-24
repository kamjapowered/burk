# 0023 — search as you type (2026-11-10, agreed, delegated)

**decision.** find searches as it is typed into, where the entry and
`design/ui.md` left a choice (`decisions/0014`). the tester's
(`e2e/find*.test.ts`):

- **a short pause, then the search.** the url and the grid follow find once
  the keys stop (about 150 ms: keys 40 ms apart ask one search, and the url
  follows within 1 s of the last key). enter still searches at once, its
  pending pause dropped, so its search is asked once.
- **the burst is the entry typing made.** a change of find pushes an entry
  unless the current one was made by typing; then it replaces it, however
  long the pause. anything else that makes an entry (a tab, the pack select,
  a mark, an asset, a link, back) ends the burst. enter after a burst
  replaces, adding none. one back returns to the search before the typing.
- typing keeps the kind tab, the pack and the tag, as enter did. a new query
  starts at the top with nothing selected (`decisions/0021`).
- the pack select reads the words from find, not the url: it applies on
  change and keeps words not yet searched.
- an emptied find is every asset (`decisions/0019`), `/?q=`.
- typing on any screen shows the search (from an asset page too); back
  returns there. the focus and the caret stay in find as a search lands;
  keys typed there are find's (`focusedKey`).
- an answer for words typed past is dropped (the screen counter, `shown`).

the builder's (`find_typing.ts`):

- **a pack page's typing searches that pack**, its tab kept (`/?q=…&pack=
  <key>&kind=…`); an asset or the export screen searches everything.
- the burst is a flag in memory, ended by every route (popstate included).
  typed words that leave the url as it is show nothing; enter on it
  searches again in place.
- a tab, the mark and the pack select read find's words, searched or not.
- a burst's passing query is a new one: no spot or seek outlives it.

**why.** the pilot found enter slow; one entry per burst keeps back useful,
where an entry per pause would be a back per half-word.

**revisit** if a burst over the whole index is felt slow (each search is
under 5 ms server side, `just real`).
