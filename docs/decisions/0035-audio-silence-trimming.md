# 0035 audio silence trimming

status: accepted (2026-12-26)

## context

many sfx clips in asset packs carry leading or trailing silence (`issues/0010`). `burk` has no audio sample decoders in `go.mod` (`decisions/0026`), and while pure Go can trim uncompressed PCM `.wav` in ~100 lines, Go has no maintained pure-Go encoders for `.ogg` or `.mp3` without CGo.

## decision

- **pure-Go `.wav` + optional `ffmpeg` for `.ogg`/`.mp3`/`.flac`:**
  - `adapter/audio` trims uncompressed PCM `.wav` (8/16/24/32-bit int and 32-bit float) in pure Go with zero external dependencies.
  - for `.ogg`, `.mp3`, and `.flac`, `adapter/audio` shells out to `ffmpeg` on `PATH` and preserves the original format and filename. if `ffmpeg` is missing, trimming returns an actionable error naming the format (`install ffmpeg to trim <ext>`).
  - non-audio assets are passed through unchanged when `--trim` is set on a mixed export.
  - `domain/port` defines the audio trimmer port; `cmd/wire.go` wires `adapter/audio` into the service so `domain/` stays pure.
- **threshold and safety:**
  - silence threshold is selectable from `-50 dB`, `-40 dB` (default, linear `0.01`), `-36 dB`, and `-30 dB` (amended in `m28.1` after `-50 dB` left `-40` to `-49 dB` room tone untrimmed in real sfx packs).
  - keep `5 ms` of leading and trailing padding (clamped to clip bounds) so attacks and decays are not clipped.
  - an all-silent clip (no sample above threshold) is returned unchanged rather than truncated to empty audio.
- **manifest and conflict rules:**
  - trimmed exports keep the original filename.
  - source bytes read from the pack are still verified against the index (`Size`, `CRC32`) before trimming.
  - `burk.json` records the trimmed file's `Size`, `CRC32`, and `"trimmed": true` (`omitempty`). it does not record per-entry `trim_db`: restoring a missing trimmed entry re-trims at the active threshold, and re-exporting an already-trimmed file keeps the existing file on disk.
  - re-exporting with the same trim mode and matching file on disk is `in game`; so is a file on disk without a manifest entry that is identical to the trimmed output; switching between untrimmed and trimmed (different bytes/mode) is `conflict` and never silently overwrites.
- **config, cli, and http:**
  - `config.json` and `/api/settings` add `strip_audio_silence` (default `false`) and `audio_trim_db` (default `-40`, allowed `-50`, `-40`, `-36`, `-30`).
  - `burk export <game> [<id>...] --trim [--trim-db N]` trims audio assets (defaults to `strip_audio_silence` and `audio_trim_db` when flags are unset; explicit flags override).
  - `GET /raw/{id}?trim=1[&db=N]` serves the trimmed audio bytes using `db` or the configured `audio_trim_db`; `POST /api/export` accepts `trim?: boolean` and `trim_db?: number` on the request.
