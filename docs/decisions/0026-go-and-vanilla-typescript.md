# 0026 go and vanilla typescript (2026-12-24, agreed)

decision: burk stays go with sqlite, and a vanilla typescript frontend with plain css and an embedded `app.js`. this deviates from `webapps/0001_stack.md`.

why: it is a local tool shipped as one binary, and go reads zips, serves http and embeds the frontend with the stdlib.
