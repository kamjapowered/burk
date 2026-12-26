# 0030 settings changes should not require restarting burk serve

status: open
filed: 2026-12-26

saving in `settings` currently prints `saved (restart for root or games changes)` even when only immediate settings (`theme`, `strip_audio_silence`, `audio_trim_db`, `hide_dotfiles`) changed, and changing `roots` or `games` actually requires restarting the `burk serve` process. hot-reload `games` and `roots` (when not pinned by `--root`) on `PUT /api/settings` so nothing in `settings` requires a restart.
