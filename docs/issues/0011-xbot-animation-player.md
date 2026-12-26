# 0011 animation-only 3d clips need a mannequin to play on

status: done in m25.1
filed: 2026-12-25

animation-only `.fbx` and `.glb` files (such as mixamo clips) carry a skeleton and clips without a mesh, so the 3d player has nothing visible to show. the player should support a default mannequin ("x-bot") to play animations on.
