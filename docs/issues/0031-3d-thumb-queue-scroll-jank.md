# 0031 scrolling through 3d animations causes severe scroll jank

status: done in m28.4
filed: 2026-12-26

scrolling through the grid of animated `.fbx` / `.glb` files stutters heavily. `thumb_queue.ts` starts 2 concurrent `draw()` jobs immediately during active scrolling (FIFO), never aborts `fetch()` when a tile leaves the DOM, never re-checks `isConnected` after `fetch()` before running synchronous main-thread `FBXLoader.parse` / WebGL `snapshot()`, and has no file-size cap.
