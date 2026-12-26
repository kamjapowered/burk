# 0021 audio trimming leaves trailing silence or renders wrong waveform

status: done in m28.1
filed: 2026-12-26

testing `[trim]` on `400-sounds-pack/door_open.wav` and `400-sounds-pack/wood_small_hollow.wav` causes the waveform to change in the middle while trailing silence is not trimmed. either the silence trimming itself is wrong or the waveform rendered for trimmed audio is incorrect.
