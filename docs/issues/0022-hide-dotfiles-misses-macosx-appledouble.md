# 0022 hide dotfiles still shows __MACOSX and ._ AppleDouble files

status: done in m28.1
filed: 2026-12-26

macOS metadata and AppleDouble files such as `__MACOSX/Bedroom Pack/._bedroom_rug.glb` still appear in the grid. clicking one fails to load in the 3D viewer with `the model __MACOSX/Bedroom Pack/._bedroom_rug.glb did not load: JSON.parse: unexpected character at line 1 column 1 of the JSON data`. verify whether `hide_dotfiles` is working as intended on `._*` entries and whether `__MACOSX` folders should also be hidden.
