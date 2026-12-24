# 0002 first-class audition shortlists and mcp server

filed: 2026-12-24
status: closed (m21.1, m21.2; mcp deferred to backlog)

## problem

agents can run `burk search --json` to narrow 100k+ assets down to ~10 candidates, but they cannot judge how an audio clip sounds or how an animation feels—only the owner can. right now the bag only lives in browser `sessionStorage`, so there is no clean handoff for an agent to hand the owner a candidate list and read back the owner's picks.

## proposal

make auditioning a first-class feature of `burk` (backend first, matching `view/text` + `view/http` + a thin `view/mcp`):

- **storage:** persistent `shortlists.json` beside `tags.json` and `licences.json` (named shortlists, optional note, ordered asset locators/ids, per-item decision: `pending` / `picked` / `rejected`).
- **cli:**
  - `burk shortlist create <name> <id>... [--note "..."]`
  - `burk shortlist list [--json]`
  - `burk shortlist show <name> [--json]`
  - `burk shortlist decide <name> [--pick <id>...] [--reject <id>...]`
  - `burk shortlist close <name>`
- **browser ui (`burk serve`):** a dedicated **audition / shortlists** screen in the top bar where the owner opens a shortlist, reads the agent's note, steps through items with arrows/spacebar/3d preview, marks `pick` or `reject` with single keys, and optionally sends picks to the bag/export.
- **mcp (`burk mcp`):** deferred to backlog in `docs/roadmap.md` (2026-12-24) — assets stay local for now and the cli already serves local shell agents; revisit (stdio or http) if assets move to a remote server or a non-shell agent needs access.
