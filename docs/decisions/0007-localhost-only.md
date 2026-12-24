# 0007 — localhost only, and the browser's guard (2026-11-09, agreed)

**decision.** `burk serve` binds `127.0.0.1`. every request's `Host` must be
`localhost` or `127.0.0.1` (with the port), and the two writes (`PUT` licence,
`POST` export) accept only `Content-Type: application/json`. no auth.

**why.** the licences forbid redistribution, so nothing ever listens beyond the
machine. but any page open in the same browser can still send requests to
localhost: a dns-rebinding page could read the index, and a cross-site form could
export into a game. the host check stops the first; a json content type cannot be
sent cross-site without a cors preflight, which burk never answers, which stops the
second. two checks, a dozen lines.

**consequences.** `--addr` accepts only loopback addresses. burk is not reachable
from the phone or another machine, on purpose.

**revisit if** never for remote access. a second local user is not a case.
