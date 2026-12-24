# Trash Pull, one-minute prototype

A feel test for the redesign Kevin asked for on 24 December 2026. It is **not** the game's code and nothing here ships: the real engine is `src/services/daily-run-engine.ts`.
Serve this folder and open `index.html` on a phone. Drag to run, tap to pull. `tools/` holds the headless runs, pictures and clip (they expect to run beside `game.js` with `@napi-rs/canvas` and `@fontsource/skranji`).
Art and sounds are the game's own (`mobile/assets`); the font is Skranji (SIL Open Font License, `art/skranji-LICENSE.txt`).
