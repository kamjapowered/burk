# 0018 error messages shift the ui layout

status: done in m23.3
filed: 2026-12-26

error messages in `burk serve` (such as `"NetworkError when attempting to fetch resource."`) render inline and shift the rest of the ui layout. there may be other inline or ad-hoc error displays with the same problem.

error messages across the app should be unified into non-shifting toast notifications.

candidate: m23
